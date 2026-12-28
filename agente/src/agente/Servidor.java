package agente;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.BindException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/**
 * Agente do Levantamento: executa o SELECT das tarefas do checklist no PostgreSQL
 * deste computador e exporta a planilha. Atende so em 127.0.0.1:47811 e so ao
 * nosso site (Origin). Rodar: java -jar agente-levantamento.jar
 */
public final class Servidor {
    static final int PORTA = 47811;
    static final String VERSAO = "1.0.0";
    private static final int MAX_CORPO = 2 * 1024 * 1024;
    private static final Pattern ORIGEM_LOCAL = Pattern.compile("^http://(localhost|127\\.0\\.0\\.1)(:\\d{1,5})?$");

    private Servidor() {}

    // Paginas em localhost so com o agente aberto em modo de teste (-Dagente.testes=true):
    // sem isso, qualquer programa que sirva uma pagina local poderia usar o agente.
    private static final boolean MODO_TESTE = Boolean.getBoolean("agente.testes");

    static boolean origemAceita(String origem) { return origemAceita(origem, MODO_TESTE); }

    static boolean origemAceita(String origem, boolean aceitaLocal) {
        if (origem == null) return false;
        return origem.equals("https://kanbanvr.web.app") || origem.equals("https://kanbanvr-teste.web.app")
            || (aceitaLocal && ORIGEM_LOCAL.matcher(origem).matches());
    }

    // Contra "DNS rebinding": o navegador manda o Host que esta na barra de endereco.
    static boolean hostAceito(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("127.0.0.1:" + PORTA) || h.equals("localhost:" + PORTA);
    }

    public static void main(String[] args) throws Exception {
        Class.forName("org.postgresql.Driver");
        HttpServer servidor;
        try {
            servidor = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORTA), 0);
        } catch (BindException e) {
            System.err.println("A porta " + PORTA + " ja esta em uso: o agente ja esta aberto?");
            System.exit(1);
            return;
        }
        servidor.createContext("/", Servidor::tratar);
        servidor.setExecutor(Executors.newFixedThreadPool(4));
        servidor.start();
        System.out.println("Agente do Levantamento " + VERSAO + " ligado em http://127.0.0.1:" + PORTA);
        try {
            Config c = Config.ler();
            System.out.println("Banco padrao: " + c.nome + " em " + c.ip + ":" + c.porta);
        } catch (ErroAgente e) {
            System.out.println("Atencao: " + semAcento(e.getMessage()));
        }
        System.out.println("Deixe esta janela aberta enquanto usa o Levantamento. Fechar a janela desliga o agente.");
    }

    private static void tratar(HttpExchange ex) throws IOException {
        long inicio = System.currentTimeMillis();
        int status = 500;
        String rota = ex.getRequestMethod() + " " + ex.getRequestURI().getPath();
        try {
            Headers pedido = ex.getRequestHeaders();
            String origem = pedido.getFirst("Origin");
            if (!hostAceito(pedido.getFirst("Host")) || !origemAceita(origem)) {
                status = 403;
                responder(ex, status, erro("Pedido recusado: o agente só atende o site do Levantamento.", "origem"));
                return;
            }
            Headers r = ex.getResponseHeaders();
            r.set("Access-Control-Allow-Origin", origem);
            r.set("Vary", "Origin");
            r.set("Cache-Control", "no-store");
            if (ex.getRequestMethod().equals("OPTIONS")) {
                r.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
                r.set("Access-Control-Allow-Headers", "Content-Type");
                r.set("Access-Control-Allow-Private-Network", "true");
                r.set("Access-Control-Max-Age", "600");
                status = 204;
                ex.sendResponseHeaders(204, -1);
                return;
            }
            Object resposta;
            try {
                resposta = rotear(ex, rota);
                status = 200;
            } catch (ErroAgente e) {
                status = e.status;
                resposta = erro(e.getMessage(), e.codigo);
            }
            responder(ex, status, resposta);
        } catch (Exception e) {
            status = 500;
            System.err.println("Erro inesperado em " + rota + ": " + e);
            try { responder(ex, 500, erro("Erro inesperado no agente.", null)); } catch (IOException x) { /* conexao fechada */ }
        } finally {
            ex.close();
            String hora = new SimpleDateFormat("HH:mm:ss").format(new Date());
            System.out.println(hora + "  " + rota + " -> " + status + " (" + (System.currentTimeMillis() - inicio) + " ms)");
        }
    }

    private static Object rotear(HttpExchange ex, String rota) throws Exception {
        if (rota.equals("GET /status")) {
            Map<String, Object> m = new LinkedHashMap<String, Object>();
            m.put("versao", VERSAO);
            Config c = Config.ler();
            m.put("banco", c.nome);
            m.put("host", c.ip);
            m.put("porta", c.porta);
            return m;
        }
        if (rota.equals("GET /bancos")) {
            Config c = Config.ler();
            Map<String, Object> m = new LinkedHashMap<String, Object>();
            m.put("padrao", c.nome);
            m.put("bancos", Banco.listar(c));
            return m;
        }
        if (rota.equals("POST /executar")) {
            Map<String, Object> corpo = Json.lerObjeto(lerCorpo(ex));
            return Banco.executar(Config.ler(), texto(corpo, "banco"), texto(corpo, "sql"));
        }
        if (rota.equals("POST /exportar")) {
            Map<String, Object> corpo = Json.lerObjeto(lerCorpo(ex));
            return exportar(corpo);
        }
        throw new ErroAgente(404, null, "Rota desconhecida: " + rota);
    }

    private static Object exportar(Map<String, Object> corpo) throws ErroAgente {
        Config c = Config.ler();
        String banco = texto(corpo, "banco");
        String sql = texto(corpo, "sql");
        GuardaSql.validar(sql);
        Path envio = Planilha.pastaDeEnvio(texto(corpo, "pasta"));
        Path destino = envio.resolve(Planilha.nomeArquivo(texto(corpo, "nome")));
        String seExistir = texto(corpo, "seExistir");
        if (Files.exists(destino)) {
            if (seExistir.equals("manter")) destino = Planilha.caminhoLivre(envio, destino.getFileName().toString());
            else if (!seExistir.equals("substituir"))
                throw new ErroAgente(409, "existe", "A planilha \"" + destino.getFileName() + "\" já existe em " + envio + ".");
        }
        long linhas = Banco.exportar(c, banco, sql, destino);
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("banco", banco);
        m.put("caminho", destino.toString());
        m.put("linhas", linhas);
        return m;
    }

    private static String texto(Map<String, Object> m, String chave) {
        Object v = m.get(chave);
        return v instanceof String ? (String) v : "";
    }

    private static String lerCorpo(HttpExchange ex) throws IOException, ErroAgente {
        InputStream in = ex.getRequestBody();
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) {
            b.write(buf, 0, n);
            if (b.size() > MAX_CORPO) throw new ErroAgente(413, null, "Pedido grande demais.");
        }
        return new String(b.toByteArray(), StandardCharsets.UTF_8);
    }

    // O console do Windows nao mostra acento do Java 8 direito: so nas mensagens da janela.
    static String semAcento(String s) {
        return java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    }

    private static Map<String, Object> erro(String mensagem, String codigo) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("erro", mensagem);
        if (codigo != null) m.put("codigo", codigo);
        return m;
    }

    private static void responder(HttpExchange ex, int status, Object corpo) throws IOException {
        byte[] bytes = Json.escrever(corpo).getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = ex.getResponseBody()) { out.write(bytes); }
    }
}
