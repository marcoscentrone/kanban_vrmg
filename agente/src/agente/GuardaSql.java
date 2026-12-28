package agente;

/**
 * Confere o SQL antes de executar: um comando so, que comeca por SELECT ou WITH.
 * Texto entre aspas, identificador entre aspas duplas, $tag$...$tag$ e comentarios
 * (-- e /* *\/, que podem ser aninhados) sao pulados ao procurar o ";".
 * A trava final e a sessao so de leitura; esta conferencia evita, por exemplo,
 * "SELECT 1; SET transaction_read_only = off".
 */
final class GuardaSql {
    static final int MAX_SQL = 100000;

    // Funcoes que, mesmo num SELECT so de leitura, mexem fora do banco: leem arquivos
    // do servidor (o .properties tem a senha), ligam em outro banco (dblink), mudam o
    // papel da sessao (set_config), derrubam conexoes ou executam texto como SQL.
    // Procuradas no SQL inteiro, inclusive dentro de texto, sem aspas duplas.
    private static final java.util.regex.Pattern PROIBIDAS = java.util.regex.Pattern.compile(
        "(?<![a-z0-9_$])(set_config|pg_read_file|pg_read_binary_file|pg_stat_file"
        + "|pg_ls_dir|pg_ls_logdir|pg_ls_waldir|pg_ls_tmpdir|pg_ls_archive_statusdir|pg_ls_replslotdir"
        + "|pg_ls_logicalsnapdir|pg_ls_logicalmapdir|pg_file_\\w+|pg_logdir_ls"
        + "|lo_import|lo_export|lo_from_bytea|lo_put|lo_create|lo_creat|lo_unlink|lo_truncate|lo_open|lo_write|lowrite"
        + "|dblink(_\\w+)?|query_to_xml|query_to_xmlschema|query_to_xml_and_xmlschema|cursor_to_xml|cursor_to_xmlschema"
        + "|pg_terminate_backend|pg_cancel_backend|pg_signal_backend|pg_reload_conf|pg_rotate_logfile|pg_promote"
        + "|pg_switch_wal|pg_create_restore_point|pg_backup_start|pg_backup_stop|pg_start_backup|pg_stop_backup"
        + "|pg_logical_emit_message|pg_log_backend_memory_contexts)(?![a-z0-9_$])");

    private static boolean letraDeNome(char c) { return Character.isLetterOrDigit(c) || c == '_' || c == '$'; }

    /** Quantos comandos o driver do PostgreSQL ve neste texto (ele e quem manda para o banco). */
    static int comandosNoDriver(String sql) throws ErroAgente { return comandosNoDriver(sql, true); }

    static int comandosNoDriver(String sql, boolean padraoStrings) throws ErroAgente {
        try {
            return org.postgresql.core.Parser.parseJdbcSql(sql, padraoStrings, false, true, false, false).size();
        } catch (java.sql.SQLException e) {
            throw new ErroAgente("O SQL não pôde ser lido: " + e.getMessage());
        }
    }

    private GuardaSql() {}

    /** Devolve o comando sem o ";" e os comentarios do fim (para caber em COPY ( ... )). */
    static String validar(String sql) throws ErroAgente { return validar(sql, true); }

    /** padraoStrings = standard_conforming_strings do servidor. Desligado (como nos bancos da VR),
     *  a barra invertida escapa dentro de qualquer '...', nao so em E'...'. */
    static String validar(String sql, boolean padraoStrings) throws ErroAgente {
        if (sql == null || sql.trim().isEmpty()) throw new ErroAgente("Esta tarefa não tem SQL para executar.");
        if (sql.length() > MAX_SQL) throw new ErroAgente("O SQL é grande demais.");
        int n = sql.length();
        int fimDoComando = -1;      // posicao do ";" que encerra o comando
        int ultimoUtil = -1;        // ultimo caractere que nao e espaco nem comentario
        int inicioUtil = -1;        // primeiro caractere util
        int parenteses = 0;         // fora de texto e comentario; nunca negativo
        int i = 0;
        while (i < n) {
            char c = sql.charAt(i);
            if (c == '-' && i + 1 < n && sql.charAt(i + 1) == '-') {
                while (i < n && sql.charAt(i) != '\n') i++;
                continue;
            }
            if (c == '/' && i + 1 < n && sql.charAt(i + 1) == '*') {
                int nivel = 1;
                i += 2;
                while (i < n && nivel > 0) {
                    if (sql.startsWith("/*", i)) { nivel++; i += 2; }
                    else if (sql.startsWith("*/", i)) { nivel--; i += 2; }
                    else i++;
                }
                if (nivel > 0) throw new ErroAgente("O SQL tem um comentário /* sem fechar.");
                continue;
            }
            if (Character.isWhitespace(c)) { i++; continue; }
            if (fimDoComando >= 0) throw new ErroAgente("O SQL tem mais de um comando. O agente executa só um SELECT.");
            if (c == ';') { fimDoComando = i; i++; continue; }
            if (inicioUtil < 0) inicioUtil = i;
            if (c == '\'' || c == '"') {
                i = fimDeAspas(sql, i, c, c == '\'' && (!padraoStrings || ehEString(sql, i)));
            } else if (c == '$' && !(i > 0 && letraDeNome(sql.charAt(i - 1)))) {
                i = fimDeDolar(sql, i); // "$" no meio de um nome (a$b) nao abre texto
            } else {
                if (c == '(') parenteses++;
                if (c == ')' && --parenteses < 0) throw new ErroAgente("O SQL tem um \")\" sem \"(\".");
                i++;
            }
            ultimoUtil = i - 1;
        }
        if (inicioUtil < 0) throw new ErroAgente("Esta tarefa não tem SQL para executar.");
        if (parenteses != 0) throw new ErroAgente("O SQL tem um \"(\" sem \")\".");
        String palavra = primeiraPalavra(sql, inicioUtil);
        if (!palavra.equals("SELECT") && !palavra.equals("WITH"))
            throw new ErroAgente("O agente só executa consultas (SELECT). Este SQL começa com " + palavra + ": use \"Copiar SQL\".");
        String comando = sql.substring(0, ultimoUtil + 1).trim();
        java.util.regex.Matcher m = PROIBIDAS.matcher(sql.toLowerCase(java.util.Locale.ROOT).replace("\"", ""));
        if (m.find()) throw new ErroAgente("O agente não executa a função " + m.group(1) + ". Use \"Copiar SQL\".");
        if (comandosNoDriver(comando, padraoStrings) != 1) throw new ErroAgente("O SQL tem mais de um comando. O agente executa só um SELECT.");
        return comando;
    }

    // E'...' (ou e'...'): a barra invertida escapa o caractere seguinte.
    private static boolean ehEString(String sql, int i) {
        if (i < 1) return false;
        char e = sql.charAt(i - 1);
        return (e == 'E' || e == 'e') && !(i >= 2 && letraDeNome(sql.charAt(i - 2)));
    }

    private static int fimDeAspas(String sql, int i, char aspa, boolean barraEscapa) throws ErroAgente {
        int n = sql.length();
        int j = i + 1;
        while (j < n) {
            if (barraEscapa && sql.charAt(j) == '\\') { j += 2; continue; }
            if (sql.charAt(j) == aspa) {
                if (j + 1 < n && sql.charAt(j + 1) == aspa) { j += 2; continue; }
                return j + 1;
            }
            j++;
        }
        throw new ErroAgente("O SQL tem " + (aspa == '\'' ? "um texto" : "um nome entre aspas") + " sem fechar.");
    }

    // $tag$ ... $tag$ (tag pode ser vazia). "$1" (parametro) nao abre nada.
    private static int fimDeDolar(String sql, int i) throws ErroAgente {
        int n = sql.length();
        int j = i + 1;
        while (j < n && (Character.isLetterOrDigit(sql.charAt(j)) || sql.charAt(j) == '_')) j++;
        if (j >= n || sql.charAt(j) != '$' || (j > i + 1 && Character.isDigit(sql.charAt(i + 1)))) return i + 1;
        String tag = sql.substring(i, j + 1);
        int fim = sql.indexOf(tag, j + 1);
        if (fim < 0) throw new ErroAgente("O SQL tem um texto " + tag + " sem fechar.");
        return fim + tag.length();
    }

    private static String primeiraPalavra(String sql, int i) {
        int j = i;
        while (j < sql.length() && (Character.isLetterOrDigit(sql.charAt(j)) || sql.charAt(j) == '_')) j++;
        String p = sql.substring(i, j).toUpperCase(java.util.Locale.ROOT);
        return p.isEmpty() ? sql.substring(i, Math.min(sql.length(), i + 10)) : p;
    }
}
