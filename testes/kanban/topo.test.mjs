// Barra do topo: o que cada pessoa ve.
import { test } from "node:test";
import assert from "node:assert/strict";
import { linksDoTopo } from "../../js/topo.js";

const p = (extra) => ({ admin: false, supervisor: false, departamentos: [], ...extra });

test("aba Projetos: so admin e quem e da MIGRACAO", () => {
  assert.equal(linksDoTopo(p({ departamentos: ["MIGRACAO"] })).projetos, true);
  assert.equal(linksDoTopo(p({ admin: true })).projetos, true);
  assert.equal(linksDoTopo(p({ supervisor: true, departamentos: ["COMERCIAL"] })).projetos, false);
  assert.equal(linksDoTopo({ admin: false }).projetos, false);
});
test("admin e supervisor abrem Configurações; os demais, Relatórios", () => {
  assert.deepEqual(linksDoTopo(p({ admin: true })).atalho, { rotulo: "Configurações", pagina: "admin.html", primeiroAcesso: false });
  assert.equal(linksDoTopo(p({ supervisor: true })).atalho.pagina, "admin.html");
  assert.deepEqual(linksDoTopo(p()).atalho, { rotulo: "Relatórios", pagina: "relatorio.html", primeiroAcesso: false });
});
test("modo aberto: qualquer um entra para cadastrar o primeiro administrador", () => {
  assert.deepEqual(linksDoTopo(p(), true).atalho, { rotulo: "Configurações", pagina: "admin.html", primeiroAcesso: true });
  assert.equal(linksDoTopo(p({ admin: true }), true).atalho.primeiroAcesso, false);
});
