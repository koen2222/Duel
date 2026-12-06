// ==========================================
// BORD — de punten, lijnen en buren staan sinds #9 in src/regels/bord.js (daar
// ook de geschiedenis van de vorm). Hier alleen wat het tekenen erbij nodig heeft.
// ==========================================
const BOARD_CX = 270;
const { BOARD_COL_X, BOARD_ROW_Y, NODES, ROUTES, ADJ } = Regels;
// Nauwelijks nog dieptewerking: alleen een subtiel verschil zodat de achterste
// rij niet even zwaar oogt als de voorste.
function depthScale(y) { return 0.93 + 0.07 * Math.min(1, Math.max(0, (y - BOARD_ROW_Y[0]) / (BOARD_ROW_Y[4] - BOARD_ROW_Y[0]))); }

