package agente;

/** Erro que vai para a tela como esta (mensagem em portugues, sem senha). */
final class ErroAgente extends Exception {
    final int status;
    final String codigo;

    ErroAgente(String mensagem) { this(400, null, mensagem); }

    ErroAgente(int status, String codigo, String mensagem) {
        super(mensagem);
        this.status = status;
        this.codigo = codigo;
    }
}
