/* AlertaBarrio - Datos de la zona piloto
   El mapa es ilustrativo (no a escala real). Las coordenadas se expresan en metros
   dentro de un plano de 1600 x 1000 m que representa la zona piloto de Jesús María. */

const MAP_W = 1600;
const MAP_H = 1000;

/* Calles principales del plano ilustrativo */
const STREETS = [
  { name: "Av. Brasil", from: [720, 0], to: [790, 1000], w: 28 },
  { name: "Av. Salaverry", from: [1310, 0], to: [1345, 1000], w: 24 },
  { name: "Av. Gregorio Escobedo", from: [255, 0], to: [270, 1000], w: 16 },
  { name: "Jr. Nazca", from: [1040, 0], to: [1055, 1000], w: 12 },
  { name: "Av. Cuba", from: [0, 575], to: [1600, 525], w: 24 },
  { name: "Av. San Felipe", from: [0, 255], to: [1600, 230], w: 18 },
  { name: "Jr. Huiracocha", from: [0, 830], to: [1600, 805], w: 14 }
];

const PARKS = [
  { name: "Campo de Marte", x: 830, y: 600, w: 190, h: 180 },
  { name: "Parque de la Residencial San Felipe", x: 330, y: 120, w: 150, h: 110 },
  { name: "Parque Castilla", x: 1100, y: 840, w: 160, h: 120 }
];

/* Lugares que se pueden buscar (HU-18) */
const PLACES = [
  { name: "Av. Brasil cdra. 12", detail: "Jesús María", x: 740, y: 300 },
  { name: "Av. Brasil cdra. 20", detail: "Jesús María", x: 768, y: 700 },
  { name: "Av. Brasil y Av. Cuba", detail: "Intersección", x: 760, y: 548 },
  { name: "Av. Salaverry cdra. 15", detail: "Jesús María", x: 1322, y: 380 },
  { name: "Av. Cuba cdra. 8", detail: "Jesús María", x: 520, y: 560 },
  { name: "Av. San Felipe cdra. 6", detail: "Jesús María", x: 480, y: 247 },
  { name: "Jr. Huiracocha cdra. 13", detail: "Jesús María", x: 520, y: 822 },
  { name: "Av. Gregorio Escobedo cdra. 5", detail: "Jesús María", x: 263, y: 640 },
  { name: "Jr. Nazca cdra. 2", detail: "Jesús María", x: 1047, y: 420 },
  { name: "Campo de Marte", detail: "Parque", x: 925, y: 690 },
  { name: "Residencial San Felipe", detail: "Conjunto residencial", x: 405, y: 175 },
  { name: "Hospital Rebagliati", detail: "Av. Salaverry", x: 1200, y: 330 },
  { name: "Parque Castilla", detail: "Parque", x: 1180, y: 900 },
  { name: "Paradero Av. Brasil / Av. San Felipe", detail: "Paradero", x: 732, y: 238, stop: true },
  { name: "Paradero Av. Brasil / Av. Cuba", detail: "Paradero", x: 752, y: 562, stop: true },
  { name: "Paradero Av. Salaverry / Av. Cuba", detail: "Paradero", x: 1318, y: 538, stop: true },
  { name: "Paradero Av. Salaverry / Jr. Huiracocha", detail: "Paradero", x: 1336, y: 815, stop: true },
  { name: "Jesús María", detail: "Distrito (zona piloto)", x: 800, y: 500 }
];

/* Categorías de reporte */
const CATEGORIES = {
  robo:          { type: "incidente", label: "Robo", icon: "wallet" },
  intento_robo:  { type: "incidente", label: "Intento de robo", icon: "hand-grab" },
  agresion:      { type: "incidente", label: "Agresión", icon: "shield" },
  acoso:         { type: "incidente", label: "Acoso", icon: "message-circle-warning" },
  poste_apagado: { type: "peligro", label: "Poste apagado", icon: "lightbulb-off" },
  buzon:         { type: "peligro", label: "Buzón sin tapa", icon: "circle-dot" },
  vereda:        { type: "peligro", label: "Vereda deteriorada", icon: "rectangle-horizontal" },
  obstaculo:     { type: "peligro", label: "Obstáculo u obra", icon: "traffic-cone" }
};

const TYPE_LABEL = { incidente: "Incidente de seguridad", peligro: "Peligro físico" };
const STATUS_LABEL = { activo: "Activo", por_confirmar: "Por confirmar", solucionado: "Solucionado" };

/* Reportes de ejemplo. Las fechas son relativas al momento en que se abre la página,
   para que siempre existan reportes recientes y antiguos que permitan probar las HU. */
const H = 3600 * 1000;
const D = 24 * H;

function seedReports(now) {
  const t = (ms) => new Date(now - ms).toISOString();
  return [
    { id: "R-101", category: "poste_apagado", x: 742, y: 320, address: "Av. Brasil cdra. 12, frente al paradero",
      occurredAt: t(26 * H), createdAt: t(2 * H), description: "El poste frente al paradero no enciende desde ayer por la noche.",
      status: "activo", confirmations: [{ u: "u-demo-2", at: t(50 * 60 * 1000) }, { u: "u-demo-3", at: t(70 * 60 * 1000) }, { u: "u-demo-4", at: t(90 * 60 * 1000) }],
      solvedVotes: [{ u: "u-demo-5", at: t(30 * 60 * 1000) }], seen: [], flags: [], author: "u-demo-1" },
    { id: "R-102", category: "robo", x: 610, y: 552, address: "Av. Cuba cdra. 9, cerca a la esquina con Jr. Talara",
      occurredAt: t(5 * H), createdAt: t(4.5 * H), description: "Le arrebataron el celular a una persona que esperaba el bus.",
      seen: [{ u: "u-demo-3", at: t(3 * H) }], flags: [], author: "u-demo-2" },
    { id: "R-103", category: "obstaculo", x: 690, y: 760, address: "Av. Brasil cdra. 20, vereda oeste",
      occurredAt: t(30 * H), createdAt: t(29 * H), description: "Material de construcción ocupa toda la vereda; hay que bajar a la pista.",
      status: "activo", confirmations: [{ u: "u-demo-4", at: t(8 * H) }], solvedVotes: [], seen: [], flags: [], author: "u-demo-3" },
    { id: "R-104", category: "buzon", x: 1180, y: 520, address: "Av. Cuba cdra. 3, junto al grifo",
      occurredAt: t(12 * D), createdAt: t(12 * D), description: "Buzón sin tapa en la vereda.",
      status: "solucionado", confirmations: [{ u: "u-demo-2", at: t(11 * D) }], solvedVotes: [{ u: "u-demo-3", at: t(2 * D) }, { u: "u-demo-4", at: t(2 * D - H) }],
      statusChangedAt: t(2 * D - H), seen: [], flags: [], author: "u-demo-5" },
    { id: "R-105", category: "acoso", x: 1150, y: 260, address: "Av. San Felipe cdra. 2, salida del hospital",
      occurredAt: t(10 * D), createdAt: t(10 * D), description: "Una persona siguió e incomodó con comentarios a una estudiante.",
      seen: [], flags: [], author: "u-demo-4" },
    { id: "R-106", category: "vereda", x: 300, y: 690, address: "Av. Gregorio Escobedo cdra. 6",
      occurredAt: t(9 * D), createdAt: t(9 * D), description: "Vereda hundida y con losetas sueltas por unos 5 metros.",
      status: "activo", confirmations: [], solvedVotes: [], seen: [], flags: [], author: "u-demo-2" },
    { id: "R-107", category: "poste_apagado", x: 520, y: 815, address: "Jr. Huiracocha cdra. 13",
      occurredAt: t(3 * D), createdAt: t(3 * D), description: "Dos postes seguidos apagados; la cuadra queda oscura.",
      status: "activo", confirmations: [{ u: "u-demo-3", at: t(1 * D) }], solvedVotes: [], seen: [], flags: [], author: "u-demo-4" },
    { id: "R-108", category: "intento_robo", x: 1325, y: 610, address: "Av. Salaverry cdra. 18",
      occurredAt: t(20 * H), createdAt: t(19 * H), description: "Intentaron quitarle la mochila a un estudiante; la persona logró alejarse.",
      seen: [], flags: [], author: "u-demo-5" },
    { id: "R-109", category: "poste_apagado", x: 1048, y: 360, address: "Jr. Nazca cdra. 2",
      occurredAt: t(5 * D), createdAt: t(5 * D), description: "Poste apagado en la esquina.",
      status: "activo", confirmations: [{ u: "u-demo-2", at: t(4 * D) }], solvedVotes: [], seen: [], flags: [], author: "u-demo-3" },
    { id: "R-110", category: "agresion", x: 260, y: 300, address: "Av. Gregorio Escobedo cdra. 2",
      occurredAt: t(2 * D + 4 * H), createdAt: t(2 * D), description: "Pelea entre dos personas a la salida de un local; intervino serenazgo.",
      seen: [], flags: [], author: "u-demo-2" },
    { id: "R-111", category: "obstaculo", x: 1336, y: 790, address: "Av. Salaverry con Jr. Huiracocha",
      occurredAt: t(6 * H), createdAt: t(6 * H), description: "Zanja abierta por obra sin señalización en el cruce peatonal.",
      status: "activo", confirmations: [], solvedVotes: [], seen: [], flags: [{ u: "u-demo-3", reason: "falsa" }, { u: "u-demo-4", reason: "falsa" }], author: "u-demo-5" },
    { id: "R-112", category: "robo", x: 770, y: 655, address: "Av. Brasil cdra. 19, frente al Campo de Marte",
      occurredAt: t(26 * D), createdAt: t(26 * D), description: "Robo de bicicleta estacionada.",
      seen: [], flags: [], author: "u-demo-3" },
    { id: "R-113", category: "vereda", x: 880, y: 540, address: "Av. Cuba cdra. 6",
      occurredAt: t(15 * D), createdAt: t(15 * D), description: "Raíces levantaron la vereda; riesgo de tropiezo.",
      status: "activo", confirmations: [{ u: "u-demo-4", at: t(13 * D) }], solvedVotes: [], seen: [], flags: [], author: "u-demo-2" },
    { id: "R-114", category: "poste_apagado", x: 1230, y: 812, address: "Jr. Huiracocha cdra. 3",
      occurredAt: t(12 * H), createdAt: t(12 * H), description: "Poste apagado frente al parque.",
      status: "activo", confirmations: [], solvedVotes: [], seen: [], flags: [], author: "u-demo-5" },
    { id: "R-115", category: "acoso", x: 745, y: 420, address: "Av. Brasil cdra. 15",
      occurredAt: t(22 * H), createdAt: t(21 * H), description: "Comentarios ofensivos a peatones desde un auto estacionado.",
      seen: [], flags: [], author: "u-demo-4" },
    { id: "R-116", category: "buzon", x: 430, y: 255, address: "Av. San Felipe cdra. 7",
      occurredAt: t(36 * H), createdAt: t(35 * H), description: "Buzón con la tapa rota y hundida.",
      status: "activo", confirmations: [{ u: "u-demo-2", at: t(10 * H) }, { u: "u-demo-5", at: t(4 * H) }], solvedVotes: [], seen: [], flags: [], author: "u-demo-3" },
    { id: "R-117", category: "robo", x: 1188, y: 470, address: "Av. Salaverry cdra. 16, frente al hospital",
      occurredAt: t(40 * 60 * 1000), createdAt: t(35 * 60 * 1000), description: "Robo de celular a una persona que salía del hospital.",
      seen: [], flags: [], author: "u-demo-4" },
    { id: "R-118", category: "obstaculo", x: 1010, y: 578, address: "Av. Cuba cdra. 5",
      occurredAt: t(26 * H), createdAt: t(25 * H), description: "Andamio de una obra ocupa la vereda; hay que bajar a la pista.",
      status: "activo", confirmations: [{ u: "u-demo-2", at: t(6 * H) }], solvedVotes: [], seen: [], flags: [], author: "u-demo-5" },
    { id: "R-119", category: "poste_apagado", x: 1210, y: 395, address: "Av. Salaverry cdra. 15, paradero del hospital",
      occurredAt: t(4 * H), createdAt: t(3 * H), description: "Poste apagado junto al paradero.",
      status: "activo", confirmations: [], solvedVotes: [], seen: [], flags: [], author: "u-demo-2" }
  ];
}

/* Expresiones que sugieren generalizaciones o estigmatización (HU-25) */
const JUDGMENT_PATTERNS = [
  /barrio peligros/i, /zona peligros/i, /zona roja/i, /calle peligros/i,
  /gente rara/i, /gente de mal/i, /tenía cara de/i, /tenia cara de/i, /por su aspecto/i,
  /lleno de (rateros|delincuentes|choros)/i, /siempre roban/i, /puro(s)? (choro|ratero|delincuente)/i,
  /\b(choros?|fumones?|pirañas?)\b/i
];
