package agente;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Onde e com que nome a planilha (CSV) e gravada: <pasta do projeto>/PLANILHAS/ENVIAR/<nome>.csv. */
final class Planilha {
    private static final Pattern PROIBIDOS = Pattern.compile("[<>:\"/\\\\|?*\\x00-\\x1f]");
    private static final Set<String> RESERVADOS = new HashSet<String>(Arrays.asList(
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"));

    private Planilha() {}

    /** Nome do relatorio como nome de arquivo do Windows (sem pastas), terminando em .csv. */
    static String nomeArquivo(String base) {
        String n = (base == null ? "" : base).replaceAll("\\s+", " ");
        n = PROIBIDOS.matcher(n).replaceAll("_");
        n = aparar(n);
        if (n.length() > 150) n = aparar(n.substring(0, 150));
        if (n.isEmpty()) n = "resultado";
        if (RESERVADOS.contains(n.split("\\.")[0].toUpperCase(Locale.ROOT))) n = "_" + n;
        return n.toLowerCase(Locale.ROOT).endsWith(".csv") ? n : n + ".csv";
    }

    // Tira espacos e pontos das pontas (".." vira vazio).
    private static String aparar(String s) {
        int a = 0, b = s.length();
        while (a < b && (s.charAt(a) == ' ' || s.charAt(a) == '.')) a++;
        while (b > a && (s.charAt(b - 1) == ' ' || s.charAt(b - 1) == '.')) b--;
        return s.substring(a, b);
    }

    /** <pasta>/PLANILHAS/ENVIAR, criando as duas se faltarem. A pasta do projeto tem de existir. */
    static Path pastaDeEnvio(String pasta) throws ErroAgente {
        if (pasta == null || pasta.trim().isEmpty())
            throw new ErroAgente(400, "semPasta", "Preencha a Pasta do projeto em Editar para exportar a planilha.");
        Path p;
        try { p = Paths.get(pasta.trim()); } catch (Exception e) { throw new ErroAgente("A Pasta do projeto não é um caminho válido: " + pasta); }
        if (!caminhoAceito(pasta.trim(), java.io.File.separatorChar == '\\') || !p.isAbsolute())
            throw new ErroAgente("A Pasta do projeto precisa ser uma pasta deste computador, com o caminho completo "
                + "(ex.: G:\\Meu Drive\\...). Pasta de rede (\\\\servidor\\...) não é aceita: " + pasta);
        if (!Files.isDirectory(p)) throw new ErroAgente(400, "pastaNaoExiste", "A Pasta do projeto não existe neste computador: " + pasta);
        Path envio = p.resolve("PLANILHAS").resolve("ENVIAR");
        try { Files.createDirectories(envio); }
        catch (IOException e) { throw new ErroAgente("Não consegui criar " + envio + ": " + e.getMessage()); }
        return envio;
    }

    /** Pasta de rede (\\\\servidor, //servidor) nunca: ao abrir, o Windows mandaria o login para la.
     *  No Windows, so com letra de unidade (C:\\, G:\\...). */
    static boolean caminhoAceito(String pasta, boolean windows) {
        if (pasta.startsWith("\\\\") || pasta.startsWith("//") || pasta.startsWith("\\/") || pasta.startsWith("/\\")) return false;
        return windows ? pasta.matches("^[A-Za-z]:[\\\\/].*") : pasta.startsWith("/");
    }

    /** Proximo nome livre, como o Windows: "nome (2).csv", "nome (3).csv"... */
    static Path caminhoLivre(Path pasta, String nome) {
        int ponto = nome.lastIndexOf('.');
        String base = ponto > 0 ? nome.substring(0, ponto) : nome;
        String ext = ponto > 0 ? nome.substring(ponto) : "";
        for (int n = 2; ; n++) {
            Path p = pasta.resolve(base + " (" + n + ")" + ext);
            if (!Files.exists(p)) return p;
        }
    }
}
