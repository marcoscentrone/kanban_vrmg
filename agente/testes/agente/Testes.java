package agente;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Testes do agente, sem biblioteca: rodar com "java agente.Testes". Sai com 1 se algum falhar. */
public final class Testes {
    private static int ok = 0;
    private static final List<String> falhas = new ArrayList<String>();

    interface Caso { void rodar() throws Exception; }

    private static void caso(String nome, Caso c) {
        try { c.rodar(); ok++; System.out.println("ok   " + nome); }
        catch (Throwable e) { falhas.add(nome); System.out.println("FALHOU " + nome + ": " + e); }
    }

    private static void igual(Object esperado, Object obtido) {
        if (esperado == null ? obtido != null : !esperado.equals(obtido))
            throw new AssertionError("esperado <" + esperado + "> mas veio <" + obtido + ">");
    }

    private static void verdade(boolean b, String msg) { if (!b) throw new AssertionError(msg); }

    private static void recusa(String sql) {
        try { GuardaSql.validar(sql); } catch (ErroAgente e) { return; }
        throw new AssertionError("deveria recusar: " + sql);
    }

    private static Path properties(String conteudo) throws Exception {
        File f = File.createTempFile("vrimplantacao", ".properties");
        f.deleteOnExit();
        Writer w = new OutputStreamWriter(new FileOutputStream(f), StandardCharsets.ISO_8859_1);
        w.write(conteudo);
        w.close();
        return f.toPath();
    }

    public static void main(String[] args) throws Exception {
        // ---- SQL ----
        caso("aceita SELECT simples", () -> igual("SELECT COUNT(*) FROM produto", GuardaSql.validar("SELECT COUNT(*) FROM produto")));
        caso("aceita select minusculo com ; e espacos no fim", () -> igual("select 1", GuardaSql.validar("  select 1 ;  \n")));
        caso("aceita WITH", () -> GuardaSql.validar("WITH a AS (SELECT 1) SELECT * FROM a"));
        caso("aceita comentario antes e depois", () ->
            igual("-- totais\nSELECT 1", GuardaSql.validar("-- totais\nSELECT 1;\n-- fim\n")));
        caso("aceita ; dentro de texto, identificador e $$", () -> {
            GuardaSql.validar("SELECT ';' AS \"a;b\", $x$;$x$, 'it''s;'");
        });
        caso("aceita comentario de bloco aninhado", () -> GuardaSql.validar("/* a /* b */ c */ SELECT 1"));
        caso("recusa UPDATE", () -> recusa("UPDATE produto SET descricao = 'x'"));
        caso("recusa DELETE com comentario antes", () -> recusa("/* SELECT */ DELETE FROM produto"));
        caso("recusa dois comandos", () -> recusa("SELECT 1; DELETE FROM produto"));
        caso("recusa SET depois do SELECT", () -> recusa("SELECT 1; SET transaction_read_only = off"));
        caso("recusa vazio e so comentario", () -> { recusa(""); recusa("   "); recusa("-- nada"); recusa(null); });
        caso("recusa texto sem fechar", () -> recusa("SELECT 'abc"));
        caso("recusa SELECTX (palavra inteira)", () -> recusa("SELECTX 1"));
        caso("recusa comando grande demais", () -> {
            char[] c = new char[GuardaSql.MAX_SQL + 1]; Arrays.fill(c, ' ');
            recusa("SELECT 1" + new String(c));
        });

        // ---- Config ----
        caso("ehLocal", () -> {
            verdade(Config.ehLocal("localhost"), "localhost");
            verdade(Config.ehLocal(" 127.0.0.1 "), "127.0.0.1");
            verdade(Config.ehLocal("::1"), "::1");
            verdade(Config.ehLocal("LOCALHOST"), "caixa");
            verdade(!Config.ehLocal("192.168.0.10"), "rede");
            verdade(!Config.ehLocal("127.0.0.1.exemplo.com"), "nome falso");
            verdade(!Config.ehLocal(""), "vazio");
            verdade(!Config.ehLocal(null), "null");
        });
        caso("le o properties com espaco antes do =", () -> {
            Config c = Config.ler(properties("database.ip = 127.0.0.1\ndatabase.porta = 8745\ndatabase.nome = neon \n"
                + "database.usuario = postgres\ndatabase.senha = s3gredo\n"));
            igual("127.0.0.1", c.ip); igual(8745, c.porta); igual("neon", c.nome); igual("postgres", c.usuario);
        });
        caso("recusa properties com banco fora deste computador", () -> {
            try {
                Config.ler(properties("database.ip = 10.0.0.5\ndatabase.porta = 5432\ndatabase.nome = cli\ndatabase.usuario = u\ndatabase.senha = s\n"));
            } catch (ErroAgente e) {
                verdade(e.getMessage().contains("10.0.0.5"), "mensagem diz o endereco");
                verdade(!e.getMessage().contains("s3gredo"), "sem senha");
                return;
            }
            throw new AssertionError("deveria recusar");
        });
        caso("recusa properties sem nome do banco", () -> {
            try { Config.ler(properties("database.ip = localhost\ndatabase.porta = 5432\n")); }
            catch (ErroAgente e) { return; }
            throw new AssertionError("deveria recusar");
        });
        caso("toString nunca mostra a senha", () -> {
            Config c = Config.ler(properties("database.ip = localhost\ndatabase.porta = 5432\ndatabase.nome = a\ndatabase.usuario = u\ndatabase.senha = s3gredo\n"));
            verdade(!c.toString().contains("s3gredo"), c.toString());
        });
        caso("url do banco: escapa o nome e poe colchetes no IPv6", () -> {
            Config c = Config.ler(properties("database.ip = ::1\ndatabase.porta = 5432\ndatabase.nome = a\ndatabase.usuario = u\ndatabase.senha = s\n"));
            igual("jdbc:postgresql://[::1]:5432/meu%20banco%2Fx", c.url("meu banco/x"));
        });
        caso("arquivo padrao por sistema", () -> {
            igual("C:\\vr\\implantacao\\vrimplantacao.properties", Config.arquivoPadrao("Windows 11").toString().replace('/', '\\'));
            igual("/vr/implantacao/vrimplantacao.properties", Config.arquivoPadrao("Linux").toString().replace('\\', '/'));
        });

        // ---- Planilha ----
        caso("nome do arquivo: limpo, sem pastas, com .csv", () -> {
            igual("Produtos diferentes com o mesmo EAN.csv", Planilha.nomeArquivo("Produtos diferentes com o mesmo EAN"));
            String n = Planilha.nomeArquivo("..\\..\\x/y");
            verdade(!n.contains("\\") && !n.contains("/"), n);
            igual("resultado.csv", Planilha.nomeArquivo("  ..  "));
            igual("_CON.csv", Planilha.nomeArquivo("CON"));
            igual("a b.csv", Planilha.nomeArquivo("a\n\tb"));
            igual("x.csv", Planilha.nomeArquivo("x.csv"));
        });
        caso("pasta de envio: cria PLANILHAS/ENVIAR; pasta que nao existe recusa", () -> {
            Path raiz = Files.createTempDirectory("projeto");
            Path envio = Planilha.pastaDeEnvio(raiz.toString());
            igual(raiz.resolve("PLANILHAS").resolve("ENVIAR"), envio);
            verdade(Files.isDirectory(envio), "criou");
            try { Planilha.pastaDeEnvio(raiz.resolve("nao-existe").toString()); throw new AssertionError("deveria recusar"); }
            catch (ErroAgente e) { /* ok */ }
            try { Planilha.pastaDeEnvio("relativa"); throw new AssertionError("deveria recusar relativa"); }
            catch (ErroAgente e) { /* ok */ }
            try { Planilha.pastaDeEnvio(""); throw new AssertionError("deveria recusar vazia"); }
            catch (ErroAgente e) { /* ok */ }
        });
        caso("caminho livre: nome (2), nome (3)", () -> {
            Path p = Files.createTempDirectory("envio");
            Files.write(p.resolve("a.csv"), new byte[0]);
            igual(p.resolve("a (2).csv"), Planilha.caminhoLivre(p, "a.csv"));
            Files.write(p.resolve("a (2).csv"), new byte[0]);
            igual(p.resolve("a (3).csv"), Planilha.caminhoLivre(p, "a.csv"));
        });

        // ---- JSON ----
        caso("json: le objeto com texto, escape e unicode", () -> {
            Map<String, Object> m = Json.lerObjeto("{\"sql\":\"SELECT '\\u00e9'\\n\",\"n\":3,\"b\":true,\"z\":null,\"l\":[1,\"a\"]}");
            igual("SELECT 'é'\n", m.get("sql"));
            igual(true, m.get("b"));
            verdade(m.containsKey("z") && m.get("z") == null, "null");
        });
        caso("json: recusa o que nao e objeto", () -> {
            try { Json.lerObjeto("[1]"); throw new AssertionError("deveria recusar"); } catch (ErroAgente e) { /* ok */ }
            try { Json.lerObjeto("{\"a\":"); throw new AssertionError("deveria recusar"); } catch (ErroAgente e) { /* ok */ }
        });
        caso("json: escreve com escapes", () -> {
            Map<String, Object> m = new LinkedHashMap<String, Object>();
            m.put("a", "x\"y\n\u0001");
            m.put("l", Arrays.asList("1", null));
            m.put("n", 5);
            m.put("b", false);
            igual("{\"a\":\"x\\\"y\\n\\u0001\",\"l\":[\"1\",null],\"n\":5,\"b\":false}", Json.escrever(m));
        });

        // ---- Origem e Host ----
        caso("origem aceita: so o nosso site e o computador", () -> {
            verdade(Servidor.origemAceita("https://kanbanvr.web.app"), "producao");
            verdade(Servidor.origemAceita("https://kanbanvr-teste.web.app"), "teste");
            verdade(Servidor.origemAceita("http://localhost:5000"), "local");
            verdade(Servidor.origemAceita("http://127.0.0.1:8080"), "local ip");
            verdade(!Servidor.origemAceita("https://kanbanvr.web.app.evil.com"), "falso");
            verdade(!Servidor.origemAceita("http://kanbanvr.web.app"), "sem https");
            verdade(!Servidor.origemAceita("https://evil.com"), "outro");
            verdade(!Servidor.origemAceita("http://localhost.evil.com"), "localhost falso");
            verdade(!Servidor.origemAceita(null), "sem origem");
            verdade(!Servidor.origemAceita("null"), "origem null");
        });
        caso("host aceito: so 127.0.0.1 e localhost na porta do agente", () -> {
            verdade(Servidor.hostAceito("127.0.0.1:47811"), "ip");
            verdade(Servidor.hostAceito("localhost:47811"), "localhost");
            verdade(!Servidor.hostAceito("evil.com:47811"), "rebinding");
            verdade(!Servidor.hostAceito(null), "sem host");
        });

        caso("console sem acento", () -> igual("Nao achei C:\\vr. Atencao", Servidor.semAcento("Não achei C:\\vr. Atenção")));

        System.out.println();
        System.out.println(ok + " ok, " + falhas.size() + " falharam");
        if (!falhas.isEmpty()) System.exit(1);
    }
}
