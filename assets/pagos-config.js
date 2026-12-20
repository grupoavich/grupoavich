// Configuración pública de cobros.
// Los botones "Comprar" son enlaces a /api/comprar?plan=<plan>: ese endpoint crea el pago en Polar (merchant of record) y lleva al cliente
// a su checkout. Al pagar, la licencia le llega al correo en segundos y también aparece en "Mi cuenta".
// Los productos se definen en Polar y en functions/_lib/licencias.js (o con las variables POLAR_PRODUCT_<PLAN>).
window.AVICH_PAGOS = {
  polar: {
    planes: ['personal_mensual', 'personal_anual', 'empresarial_mensual', 'empresarial_anual', 'sis_personal_mensual', 'sis_personal_vitalicio', 'sis_empresa_mensual', 'sis_empresa_vitalicio']
  }
};
