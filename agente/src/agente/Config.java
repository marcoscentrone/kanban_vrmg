package agente;

import java.io.InputStream;
import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Locale;
import java.util.Properties;

/**
 * Banco local lido do vrimplantacao.properties (o mesmo do VRImplantacao), de novo
 * a cada pedido. So aceita servidor neste computador: nunca o banco do cliente.
 * A senha fica aqui dentro: nao vai para resposta, tela nem log.
 */
final class Config {
    final String ip;
    final int porta;
    final String nome;
    final String usuario;
    private final String senha;

    private Config(String ip, int porta, String nome, String usuario, String senha) {
        this.ip = ip; this.porta = porta; this.nome = nome; this.usuario = usuario; this.senha = senha;
    }

    /** Windows: C:\vr\implantacao; Linux: /vr/implantacao. -Dagente.properties=... troca (testes). */
    static Path arquivoPadrao(String sistema) {
        String outro = System.getProperty("agente.properties");
        if (outro != null && !outro.isEmpty()) return Paths.get(outro);
        return sistema != null && sistema.toLowerCase(Locale.ROOT).startsWith("windows")
            ? Paths.get("C:\\vr\\implantacao\\vrimplantacao.properties")
            : Paths.get("/vr/implantacao/vrimplantacao.properties");
    }

    static Config ler() throws ErroAgente { return ler(arquivoPadrao(System.getProperty("os.name"))); }

    static Config ler(Path arquivo) throws ErroAgente {
        Properties p = new Properties();
        if (!Files.isRegularFile(arquivo)) throw new ErroAgente(500, "properties", "Não achei " + arquivo + ".");
        try (InputStream in = Files.newInputStream(arquivo)) {
            p.load(in);
        } catch (Exception e) {
            throw new ErroAgente(500, "properties", "Não consegui ler " + arquivo + ".");
        }
        String ip = valor(p, "database.ip");
        String nome = valor(p, "database.nome");
        String usuario = valor(p, "database.usuario");
        String portaTxt = valor(p, "database.porta");
        if (ip.isEmpty() || nome.isEmpty() || usuario.isEmpty() || portaTxt.isEmpty())
            throw new ErroAgente(500, "properties", arquivo + " não tem database.ip, porta, nome e usuario.");
        if (!ehLocal(ip))
            throw new ErroAgente(403, "naoLocal", "O banco do " + arquivo.getFileName() + " está em " + ip
                + ", fora deste computador. O agente só executa no PostgreSQL local.");
        int porta;
        try { porta = Integer.parseInt(portaTxt); } catch (NumberFormatException e) { porta = -1; }
        if (porta < 1 || porta > 65535) throw new ErroAgente(500, "properties", "database.porta inválida em " + arquivo + ".");
        return new Config(ip, porta, nome, usuario, p.getProperty("database.senha", "").trim());
    }

    private static String valor(Properties p, String chave) {
        String v = p.getProperty(chave);
        return v == null ? "" : v.trim();
    }

    static boolean ehLocal(String ip) {
        if (ip == null) return false;
        String v = ip.trim().toLowerCase(Locale.ROOT);
        return v.equals("localhost") || v.equals("127.0.0.1") || v.equals("::1") || v.equals("0:0:0:0:0:0:0:1");
    }

    String url(String banco) {
        String host = ip.contains(":") ? "[" + ip + "]" : ip;
        try {
            return "jdbc:postgresql://" + host + ":" + porta + "/" + URLEncoder.encode(banco, "UTF-8").replace("+", "%20");
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    Properties propriedades(int tempoMaxMs) {
        Properties p = new Properties();
        p.setProperty("user", usuario);
        p.setProperty("password", senha);
        p.setProperty("ApplicationName", "agente-levantamento");
        p.setProperty("connectTimeout", "10");
        p.setProperty("options", "-c default_transaction_read_only=on -c statement_timeout=" + tempoMaxMs);
        return p;
    }

    @Override public String toString() { return "Config{" + ip + ":" + porta + "/" + nome + ", usuario=" + usuario + "}"; }
}
