package agente;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.postgresql.PGConnection;

/**
 * Acesso ao PostgreSQL local: lista os bancos, executa um SELECT (ate LIMITE linhas)
 * e exporta o resultado inteiro em CSV. Sempre so leitura e terminando em ROLLBACK.
 */
final class Banco {
    static final int LIMITE = 1000;
    static final int TEMPO_CONSULTA_MS = 120000;
    static final int TEMPO_EXPORTAR_MS = 600000;
    private static final byte[] BOM = { (byte) 0xEF, (byte) 0xBB, (byte) 0xBF };

    private Banco() {}

    private static Connection abrir(Config c, String banco, int tempoMs) throws SQLException {
        Connection con = DriverManager.getConnection(c.url(banco), c.propriedades(tempoMs));
        try {
            con.setAutoCommit(false);
            con.setReadOnly(true);
            travar(con);
        } catch (SQLException e) {
            con.close();
            throw e;
        }
        return con;
    }

    // Trava extra, dentro da transacao (vale so ate o ROLLBACK): usuario superuser troca para o
    // papel pg_read_all_data (PostgreSQL 14+), que so le tabelas e nao le arquivos do servidor
    // nem liga em outros bancos. O SQL nao consegue voltar: SET e set_config sao recusados.
    private static void travar(Connection con) throws SQLException {
        try (Statement st = con.createStatement();
             ResultSet rs = st.executeQuery("SELECT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user),"
                 + " EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pg_read_all_data')")) {
            rs.next();
            if (rs.getBoolean(1) && rs.getBoolean(2)) st.execute("SET LOCAL ROLE pg_read_all_data");
        }
    }

    // A conferencia le o SQL como este servidor le (standard_conforming_strings).
    private static String conferido(Connection con, String sql) throws SQLException, ErroAgente {
        return GuardaSql.validar(sql, con.unwrap(org.postgresql.core.BaseConnection.class).getStandardConformingStrings());
    }

    private static void fechar(Connection con) {
        try { con.rollback(); } catch (SQLException e) { /* ja vai fechar */ }
        try { con.close(); } catch (SQLException e) { /* nada a fazer */ }
    }

    /** Bancos do servidor local (sem os modelos). Liga no banco do .properties ou, se nao existir, no postgres. */
    static List<String> listar(Config c) throws ErroAgente {
        String[] tentativas = { c.nome, "postgres" };
        SQLException ultimo = null;
        for (String banco : tentativas) {
            Connection con = null;
            try {
                con = abrir(c, banco, 15000);
                List<String> nomes = new ArrayList<String>();
                try (Statement st = con.createStatement();
                     ResultSet rs = st.executeQuery("SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn ORDER BY datname")) {
                    while (rs.next()) nomes.add(rs.getString(1));
                }
                return nomes;
            } catch (SQLException e) {
                ultimo = e;
                if (!"3D000".equals(e.getSQLState())) break; // so tenta o postgres se o banco nao existe
            } finally {
                if (con != null) fechar(con);
            }
        }
        throw erro(c, ultimo);
    }

    /** O banco escolhido tem de existir neste servidor local. */
    static void conferir(Config c, String banco) throws ErroAgente {
        if (banco == null || banco.isEmpty()) throw new ErroAgente("Escolha o banco.");
        if (!listar(c).contains(banco)) throw new ErroAgente(400, "bancoNaoExiste", "O banco \"" + banco + "\" não existe neste PostgreSQL.");
    }

    static Map<String, Object> executar(Config c, String banco, String sql) throws ErroAgente {
        conferir(c, banco);
        long inicio = System.nanoTime();
        Connection con = null;
        try {
            con = abrir(c, banco, TEMPO_CONSULTA_MS);
            String comando = conferido(con, sql);
            try (Statement st = con.createStatement()) {
                st.setQueryTimeout(TEMPO_CONSULTA_MS / 1000);
                st.setMaxRows(LIMITE + 1);
                st.setFetchSize(500);
                Map<String, Object> r = new LinkedHashMap<String, Object>();
                r.put("banco", banco);
                List<String> colunas = new ArrayList<String>();
                List<List<String>> linhas = new ArrayList<List<String>>();
                boolean limitado = false;
                if (st.execute(comando)) {
                    try (ResultSet rs = st.getResultSet()) {
                        ResultSetMetaData md = rs.getMetaData();
                        int n = md.getColumnCount();
                        for (int k = 1; k <= n; k++) colunas.add(md.getColumnLabel(k));
                        while (rs.next()) {
                            if (linhas.size() == LIMITE) { limitado = true; break; }
                            List<String> linha = new ArrayList<String>(n);
                            for (int k = 1; k <= n; k++) linha.add(rs.getString(k));
                            linhas.add(linha);
                        }
                    }
                } else {
                    r.put("mensagem", "O SQL foi executado, mas não retornou registros.");
                }
                r.put("colunas", colunas);
                r.put("linhas", linhas);
                r.put("quantidade", linhas.size());
                r.put("limitado", limitado);
                r.put("limite", LIMITE);
                r.put("tempoMs", (System.nanoTime() - inicio) / 1000000L);
                return r;
            }
        } catch (SQLException e) {
            throw erro(c, e);
        } finally {
            if (con != null) fechar(con);
        }
    }

    /** Grava o CSV (UTF-8 com BOM, ";") num temporario da mesma pasta e troca pelo definitivo. */
    static long exportar(Config c, String banco, String sql, Path destino) throws ErroAgente {
        conferir(c, banco);
        Path tmp = null;
        Connection con = null;
        try {
            con = abrir(c, banco, TEMPO_EXPORTAR_MS);
            String copy = "COPY (\n" + conferido(con, sql) + "\n) TO STDOUT WITH (FORMAT csv, HEADER true, DELIMITER ';', QUOTE '\"', ENCODING 'UTF8')";
            tmp = Files.createTempFile(destino.getParent(), ".exportando-", ".tmp");
            long linhas;
            try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(tmp), 1 << 16)) {
                out.write(BOM);
                linhas = con.unwrap(PGConnection.class).getCopyAPI().copyOut(copy, out);
            }
            try {
                Files.move(tmp, destino, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, destino, StandardCopyOption.REPLACE_EXISTING);
            }
            tmp = null;
            return linhas;
        } catch (SQLException e) {
            throw erro(c, e);
        } catch (IOException e) {
            throw new ErroAgente("Não consegui gravar " + destino + ": o arquivo pode estar aberto no Excel. (" + e.getMessage() + ")");
        } finally {
            if (con != null) fechar(con);
            if (tmp != null) try { Files.deleteIfExists(tmp); } catch (IOException e) { /* nada */ }
        }
    }

    // Mensagem para a tela. As mensagens do driver nao trazem a senha.
    private static ErroAgente erro(Config c, SQLException e) {
        String estado = e == null ? "" : String.valueOf(e.getSQLState());
        String msg = e == null ? "" : String.valueOf(e.getMessage());
        if (estado.equals("25006")) return new ErroAgente(400, "soLeitura", "O SQL tenta alterar dados, e o agente só lê. Use \"Copiar SQL\". (" + msg + ")");
        if (estado.equals("57014")) return new ErroAgente(400, "tempo", "O SQL passou do tempo máximo. (" + msg + ")");
        if (estado.equals("28P01") || estado.equals("28000")) return new ErroAgente(500, "senha", "O PostgreSQL recusou o usuário ou a senha do vrimplantacao.properties.");
        if (estado.equals("3D000")) return new ErroAgente(400, "bancoNaoExiste", "O banco não existe neste PostgreSQL. (" + msg + ")");
        if (estado.startsWith("08")) return new ErroAgente(503, "semBanco", "Não consegui conectar ao PostgreSQL em " + c.ip + ":" + c.porta + ". Ele está ligado?");
        return new ErroAgente(400, "sql", "Erro no SQL: " + msg);
    }
}
