// Botones "Comprar": son enlaces normales a /api/comprar?plan=..., que crea el pago en Polar y lleva al cliente a su checkout.
// Este script solo muestra "Abriendo pago…" al pulsar; sin JavaScript el enlace funciona igual.
(function () {
  var TIEMPO = 12000;
  function volver(a) {
    if (a.getAttribute('data-txt') !== null) { a.textContent = a.getAttribute('data-txt'); a.removeAttribute('data-txt'); }
    a.removeAttribute('aria-busy');
  }
  function restaurar() {
    var bs = document.querySelectorAll('[data-comprar][aria-busy]');
    for (var i = 0; i < bs.length; i++) volver(bs[i]);
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('[data-comprar]') : null;
    if (!a) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;   // abrir en otra pestaña: se deja tal cual
    if (a.getAttribute('aria-busy') === 'true') { e.preventDefault(); return; }       // evita el doble clic
    a.setAttribute('aria-busy', 'true');
    a.setAttribute('data-txt', a.textContent);
    a.textContent = 'Abriendo pago…';
    setTimeout(function () { volver(a); }, TIEMPO);
  });
  window.addEventListener('pageshow', restaurar);                                        // al volver atrás desde el pago
})();
