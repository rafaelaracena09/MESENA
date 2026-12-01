# Mecenas

App web instalable (PWA) en inglés y árabe. Los mecenas deslizan a la derecha para pagar facturas verificadas. La plataforma cobra una comisión de mediación del 3 % y le paga directamente a la empresa emisora.

## Qué incluye esta versión

- Registro e inicio de sesión. El primer usuario que se registra queda como administrador.
- **Feed deslizable:** derecha paga, izquierda salta (también con botones y flechas). Las tarjetas muestran la muestra de la factura, el nombre abreviado, la cuenta enmascarada y las verificaciones.
- **Publicar factura:** foto o PDF (máx. 5 MB), emisor, cuenta, monto y vencimiento. Queda en verificación.
- **Pago con PayPal en USD:** botones oficiales del SDK de PayPal, orden creada y capturada en el servidor. El monto lo calcula siempre el servidor.
- **Pago con cripto (USDT/USDC):** transferencia directa a la billetera de la plataforma; el mecenas registra el hash y el administrador confirma.
- **Reserva de 15 minutos:** dos mecenas no pueden pagar la misma factura a la vez.
- **Panel de administración:** verificar o rechazar facturas, subir una muestra con datos tapados, confirmar transferencias cripto, marcar facturas como pagadas al emisor con número de recibo, y ver un resumen de comisiones.
- **Idiomas:** inglés y árabe (de derecha a izquierda), con equivalente aproximado en riales sauditas.
- **Webhook de PayPal:** si un pago se reembolsa o revierte, la factura vuelve al feed.

## 
Novedades de la versión 2
Portada de marketing pública (antes de iniciar sesión) con cifras reales, cómo funciona, confianza, tipos de factura y preguntas frecuentes.
Idiomas: inglés, árabe, portugués y francés (selector arriba; se guarda en el perfil).
19 tipos de factura (luz, agua, gas, internet, teléfono, alquiler, hipoteca, colegiatura, útiles, salud, medicinas, hospital, seguro, guardería, transporte, préstamo, funeral, legal, otra) y tamaño del hogar.
Perfil de cada persona: rol (ayuda / necesita ayuda / ambos), ciudad, país, teléfono, idioma, biografía, donaciones anónimas por defecto, cambio de contraseña e historial de pagos y donaciones.
Fondo Mecenas: donaciones en cripto a un fondo que se reparte una vez al año, por nivel de necesidad (1 a 5) y luego por fecha de vencimiento. Solo se pagan facturas completas; el saldo pasa al año siguiente. La plataforma cobra el 10 % de lo que recauda el fondo en cada reparto.
Administración: facturas por estado con búsqueda y nivel de necesidad, retirar del feed, confirmar donaciones (con monto real recibido), vista previa y ejecución del reparto anual, registro del envío del 10 % a PayPal, lista de usuarios y resumen.

Variables nuevas
ADMIN_EMAILS=su-correo@ejemplo.com   # solo estos correos son administradores (recomendado en producción)
DONATION_WALLETS={"USDT (TRON TRC-20)":"T...","USDC (Polygon)":"0x..."}   # si falta, usa CRYPTO_WALLETS
POOL_FEE_RATE=0.10                    # 10 % del fondo para la plataforma
POOL_FEE_PAYPAL=su-cuenta@paypal.com  # cuenta PayPal que recibe ese 10 % (se transfiere a mano y se registra en el panel)
POOL_DISTRIBUTION_DATE=12-15          # fecha del reparto anual (MM-DD)
MIN_DONATION_CENTS=100

Cómo se cobra el 3 %

El mecenas ve tres líneas: **Bill**, **Service fee** y **Total**. *Service fee* suma la comisión del 3 % y el costo de PayPal (3.49 % + US$0.49 en EE. UU.), calculado para que la comisión llegue completa a la cuenta. Ejemplo: en una factura de US$100, el mecenas paga US$107.23 y la plataforma conserva US$3.00. En cripto no hay costo de procesamiento: paga US$103.00.

## Probar en su computadora

Requiere Node.js 20 o superior.

```bash
npm install
npm run seed        # usuarios y facturas de ejemplo (contraseña demo12345)
npm start           # http://localhost:3000
npm test            # prueba de punta a punta en modo simulado
```

Usuarios de ejemplo: `admin@mecenas.test` (administrador) y `patron@mecenas.test` (mecenas). Sin `.env`, la app arranca en modo simulado (`PAYPAL_MODE=mock`): no se mueve dinero.

## Conectar PayPal

1. Entre en developer.paypal.com con su cuenta PayPal Business.
2. En *Apps & Credentials*, cree una app en **Sandbox** y copie el *Client ID* y el *Secret*.
3. Copie `.env.example` como `.env`, ponga `PAYPAL_MODE=sandbox` y pegue las credenciales.
4. En la misma app, agregue un webhook a `https://su-dominio.com/api/paypal/webhook` con los eventos `PAYMENT.CAPTURE.REFUNDED` y `PAYMENT.CAPTURE.REVERSED`. Copie el *Webhook ID* en `PAYPAL_WEBHOOK_ID`.
5. Pruebe pagos con las cuentas de prueba de PayPal Sandbox.
6. Cuando todo funcione, cree las credenciales **Live**, cámbielas en `.env` y ponga `PAYPAL_MODE=live`.

Ajuste `USD_PCT` y `USD_FIXED_CENTS` a la tarifa real de su cuenta. Las cuentas de República Dominicana pueden tener una tarifa internacional distinta a la de EE. UU.

## Publicar en internet

La app necesita un servidor con disco permanente, porque guarda la base de datos y las facturas en `DATA_DIR`. Algunas opciones son Render, Railway o Fly.io, o un VPS con Docker:

```bash
docker build -t mecenas .
docker run -d -p 3000:3000 -v mecenas-data:/data --env-file .env mecenas
```

Use HTTPS (lo dan esos servicios) y un `SESSION_SECRET` largo y aleatorio.

## Operación diaria del administrador

1. **Verify bills:** abra la factura, confirme con el emisor que la cuenta, el titular y el monto existen. Apruebe y suba una muestra con datos tapados, o marque usar la imagen original.
2. **Crypto transfers:** revise el hash en el explorador de la red (Tronscan, Polygonscan) y confirme.
3. **Pay issuers:** pague la factura a la empresa emisora desde la cuenta de la plataforma y registre el número de recibo. El solicitante lo ve en "My bills".

## Antes de abrir al público

- **Licencias:** recibir dinero de un tercero para pagar la factura de otro puede requerir licencia de remesas o de pagos. En RD, ante la Superintendencia de Bancos; si atiende pagadores de EE. UU. o Arabia Saudita, revise también las normas de esos países.
- **PayPal:** revise con PayPal que el modelo encaja en su política de uso aceptable para su tipo de cuenta, para evitar retenciones de fondos.
- **Impuestos:** las comisiones son ingresos de la empresa y deben declararse a la DGII.
- **Términos y privacidad:** publique términos de uso y una política de privacidad, porque la app guarda facturas con datos personales.
- **Traducción:** pida a un hablante nativo que revise los textos en árabe (`public/i18n.js`).

## Estructura

```
src/server.js     rutas de la API y seguridad
src/db.js         base de datos SQLite (usuarios, facturas, pagos)
src/fees.js       cálculo de la comisión y del costo de PayPal
src/paypal.js     órdenes, captura y webhooks de PayPal (y modo simulado)
public/           interfaz: index.html, app.js, i18n.js, styles.css, PWA
scripts/seed.js   datos de ejemplo
scripts/e2e.js    prueba de punta a punta
```
