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

    private GuardaSql() {}

    /** Devolve o comando sem o ";" e os comentarios do fim (para caber em COPY ( ... )). */
    static String validar(String sql) throws ErroAgente {
        if (sql == null || sql.trim().isEmpty()) throw new ErroAgente("Esta tarefa não tem SQL para executar.");
        if (sql.length() > MAX_SQL) throw new ErroAgente("O SQL é grande demais.");
        int n = sql.length();
        int fimDoComando = -1;      // posicao do ";" que encerra o comando
        int ultimoUtil = -1;        // ultimo caractere que nao e espaco nem comentario
        int inicioUtil = -1;        // primeiro caractere util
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
                i = fimDeAspas(sql, i, c);
            } else if (c == '$') {
                i = fimDeDolar(sql, i);
            } else {
                i++;
            }
            ultimoUtil = i - 1;
        }
        if (inicioUtil < 0) throw new ErroAgente("Esta tarefa não tem SQL para executar.");
        String palavra = primeiraPalavra(sql, inicioUtil);
        if (!palavra.equals("SELECT") && !palavra.equals("WITH"))
            throw new ErroAgente("O agente só executa consultas (SELECT). Este SQL começa com " + palavra + ": use \"Copiar SQL\".");
        return sql.substring(0, ultimoUtil + 1).trim();
    }

    private static int fimDeAspas(String sql, int i, char aspa) throws ErroAgente {
        int n = sql.length();
        int j = i + 1;
        while (j < n) {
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
