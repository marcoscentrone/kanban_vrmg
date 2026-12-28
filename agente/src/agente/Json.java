package agente;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** JSON minimo (o Java 8 nao tem): ler o corpo dos pedidos e escrever as respostas. */
final class Json {
    private final String s;
    private int i;

    private Json(String s) { this.s = s; }

    @SuppressWarnings("unchecked")
    static Map<String, Object> lerObjeto(String texto) throws ErroAgente {
        Json j = new Json(texto == null ? "" : texto);
        j.espacos();
        if (j.i >= j.s.length() || j.s.charAt(j.i) != '{') throw new ErroAgente("Pedido inválido.");
        Object v = j.valor();
        j.espacos();
        if (j.i != j.s.length()) throw new ErroAgente("Pedido inválido.");
        return (Map<String, Object>) v;
    }

    private void espacos() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }

    private char proximo() throws ErroAgente {
        if (i >= s.length()) throw new ErroAgente("Pedido inválido.");
        return s.charAt(i);
    }

    private Object valor() throws ErroAgente {
        espacos();
        char c = proximo();
        if (c == '{') {
            Map<String, Object> m = new LinkedHashMap<String, Object>();
            i++; espacos();
            if (proximo() == '}') { i++; return m; }
            while (true) {
                espacos();
                if (proximo() != '"') throw new ErroAgente("Pedido inválido.");
                String chave = texto();
                espacos();
                if (proximo() != ':') throw new ErroAgente("Pedido inválido.");
                i++;
                m.put(chave, valor());
                espacos();
                char d = proximo(); i++;
                if (d == '}') return m;
                if (d != ',') throw new ErroAgente("Pedido inválido.");
            }
        }
        if (c == '[') {
            List<Object> l = new ArrayList<Object>();
            i++; espacos();
            if (proximo() == ']') { i++; return l; }
            while (true) {
                l.add(valor());
                espacos();
                char d = proximo(); i++;
                if (d == ']') return l;
                if (d != ',') throw new ErroAgente("Pedido inválido.");
            }
        }
        if (c == '"') return texto();
        if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
        if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
        if (s.startsWith("null", i)) { i += 4; return null; }
        int ini = i;
        while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
        if (ini == i) throw new ErroAgente("Pedido inválido.");
        try { return Double.valueOf(s.substring(ini, i)); }
        catch (NumberFormatException e) { throw new ErroAgente("Pedido inválido."); }
    }

    private String texto() throws ErroAgente {
        i++; // aspas
        StringBuilder b = new StringBuilder();
        while (true) {
            char c = proximo(); i++;
            if (c == '"') return b.toString();
            if (c != '\\') { b.append(c); continue; }
            char e = proximo(); i++;
            switch (e) {
                case '"': b.append('"'); break;
                case '\\': b.append('\\'); break;
                case '/': b.append('/'); break;
                case 'b': b.append('\b'); break;
                case 'f': b.append('\f'); break;
                case 'n': b.append('\n'); break;
                case 'r': b.append('\r'); break;
                case 't': b.append('\t'); break;
                case 'u':
                    if (i + 4 > s.length()) throw new ErroAgente("Pedido inválido.");
                    try { b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); }
                    catch (NumberFormatException x) { throw new ErroAgente("Pedido inválido."); }
                    i += 4;
                    break;
                default: throw new ErroAgente("Pedido inválido.");
            }
        }
    }

    static String escrever(Object v) {
        StringBuilder b = new StringBuilder();
        escrever(b, v);
        return b.toString();
    }

    private static void escrever(StringBuilder b, Object v) {
        if (v == null) { b.append("null"); return; }
        if (v instanceof Boolean || v instanceof Integer || v instanceof Long) { b.append(v); return; }
        if (v instanceof Number) { b.append(v); return; }
        if (v instanceof Map) {
            b.append('{');
            boolean primeiro = true;
            for (Map.Entry<?, ?> e : ((Map<?, ?>) v).entrySet()) {
                if (!primeiro) b.append(',');
                primeiro = false;
                escreverTexto(b, String.valueOf(e.getKey()));
                b.append(':');
                escrever(b, e.getValue());
            }
            b.append('}');
            return;
        }
        if (v instanceof Iterable) {
            b.append('[');
            boolean primeiro = true;
            for (Object x : (Iterable<?>) v) {
                if (!primeiro) b.append(',');
                primeiro = false;
                escrever(b, x);
            }
            b.append(']');
            return;
        }
        escreverTexto(b, v.toString());
    }

    private static void escreverTexto(StringBuilder b, String t) {
        b.append('"');
        for (int k = 0; k < t.length(); k++) {
            char c = t.charAt(k);
            switch (c) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\t': b.append("\\t"); break;
                default:
                    if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
            }
        }
        b.append('"');
    }
}
