const SUPABASE_URL = "https://oghwpbdwszzmzahubzdb.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_n-ZSZIV0X583sTuy7zDqkw_hwCCaRev";
const BUCKET = "selfie-absensi", CS_WA_NUMBER = "6287870967674";
const STORAGE_KOREKSI_KEY = "abs_koreksi_admin_v1", STORAGE_HAPUS_KEY = "abs_hapus_admin_v1", ADMIN_SESS_KEY = "adm_sess_v1", AUDIT_LOG_KEY = "abs_edit_audit_v1";
const MAX_SELFIE_BYTES = 2.5 * 1024 * 1024;
const KUOTA_CUTI_AWAL = 12, UANG_MAKAN_HARIAN = 35000;
const BULAN_MULAI_DROPDOWN = "2026-12", BULAN_AKHIR_DROPDOWN = "2027-12";
const CAPSUP_CABANG = { "MMBC-BGR": "MMBC BOGOR", "MMBC-PDG": "MMBC PADANG", "SKJ": "KEDAI SKJ" };
const PREFIX_CABANG = { "MMBC-BGR": ["MMBC"], "MMBC-PDG": ["PDG"], "SKJ": ["SKJ"] };
const HARI_ID = ["Min","Sen","Sel","Rab","Kam","Jum","Sab"];
const BULAN_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
const FULL_ACCESS_ADMINS = ["rifai", "andri","esa"];
const RESTRICTED_WIFI_ADMINS = ["admin"];
const hGet = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` };
const hPost = { ...hGet, "Content-Type": "application/json" };

const ADMIN_MENU_META = {
  Jaringan: { title: "Jaringan & IP", desc: "Atur mode akses jaringan & perbarui IP Wi-Fi aktif (IP kantor / publik), ." },
  Jadwal: { title: "Jadwal Bulanan", desc: "Update Cuti & Libur Staff." },
  Rekap: { title: "Rekap & Jam Kerja", desc: "Lihat rekap bulanan per staf, rincian absen masuk & pulang, dan export Excel." },
  Akses: { title: "Reset Password", desc: "Atur atau reset username dan password login pada tabel app_users." },
  Qr: { title: "QR Code & Barcode", desc: "Tampilkan atau cetak QR Code & Barcode staf aktif." },
  Storage: { title: "Alarm Storage", desc: "Pantau persentase sisa penyimpanan foto selfie (bucket selfie-absensi) dan database Supabase." }
};

let cabang="", labelCabang="", pendingCabang=null, qrKode="", namaStafAktif="", ipPublik="", blobFoto=null, scanner=null, scanning=false, isAdmin=false;
let adminSession=null, selfieStream=null, fotoSudahDiambil=false, audioCtx=null;
let mapCabang={}, daftarWifi=[], gridAdminCache={branch:"MMBC-BGR",ym:"",days:31,staff:[],map:{},telat:{}}, editTarget=null;
let backupJadwalBulan=null, isSavingGrid=false, kuasAktif="LOCK", isDraggingKuas=false, pendingPaintMap={};
let rekapBulanCache={cabang:"MMBC-BGR",ym:"",labelBln:"",isSkj:false,tarif:0,staffSummary:[],absenRows:[]};
let lastAnnouncementJenis="masuk", stafGridDataCache=null;
let stafRekapCache=[];
const signedFotoCache = new Map();

const $ = id => document.getElementById(id);
const tglWib = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const waktuWibSingkat = () => new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
const setBox = (id, msg, cls="") => { const el=$(id); if(el){ el.style.display="block"; el.className="box "+cls; el.textContent=msg; } };
const rp = n => "Rp " + Number(n || 0).toLocaleString("id-ID");
const escAttr = s => String(s??"").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/'/g,"&#39;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const escExcel = v => String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const api = (path, opt={}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: opt.body ? hPost : hGet, ...opt });
const isSkjCode = code => String(code || cabang || "").toUpperCase() === "SKJ";
const getLokasiAktif = () => ($("lokasiSelect")?.value || (isSkjCode(cabang) ? "Kedai" : "Kantor")).trim();
const normCode = v => String(v || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
const normStaffId = v => String(v || "").trim().toLowerCase();
const normDate = v => String(v || "").slice(0, 10);
const normNamaStaf = n => String(n || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const fmtJamMenit = val => { if(!val)return"-"; const m=String(val).trim().match(/^(\d{1,2}):(\d{2})/); return m?`${m[1].padStart(2,"0")}:${m[2]}`:String(val); };
const fmtDurasi = min => { const m=Math.max(0,Math.round(Number(min)||0)); return `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`; };
const namaBulanYm = ym => { const [y,m]=String(ym||BULAN_MULAI_DROPDOWN).split("-").map(Number); return (!y||!m||!BULAN_ID[m-1])?(ym||"-"):`${BULAN_ID[m-1]} ${y}`; };
const toYmd = val => {
  if (!val) return "";
  const s = String(val).trim(), m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dt = new Date(s);
  return !isNaN(dt.getTime()) ? dt.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }) : s.slice(0, 10);
};
const isSafeUrl = url => {
  try { const p = new URL(String(url || ""), window.location.origin); return p.protocol === "https:" || p.protocol === "http:"; } catch { return false; }
};

function urutkanStafCabang(staffList) {
  return [...(Array.isArray(staffList) ? staffList : [])].sort((a, b) => {
    const ra = Number(a?.sort_order ?? 999);
    const rb = Number(b?.sort_order ?? 999);
    if (ra !== rb) return ra - rb;
    return String(a?.staff_code || "").localeCompare(String(b?.staff_code || ""));
  });
}

function getPelakuEdit() {
  return adminSession?.username || getAuthCabangObj(cabang)?.user || "Admin";
}
function isUserBypassAktif(bCode = cabang) {
  const auth = getAuthCabangObj(bCode);
  const u = String(auth?.user || "").trim().toLowerCase();
  const role = String(auth?.role || "").trim().toLowerCase();
  return role === "bypass" || u === "bypass";
}
function punyaAksesPenuhAdmin() {
  const u = String(adminSession?.username || "").trim().toLowerCase();
  const role = String(adminSession?.role || "").trim().toLowerCase();
  if (role === "admin_jaringan" || role === "network_only" || role === "terbatas" || RESTRICTED_WIFI_ADMINS.includes(u)) {
    return false;
  }
  if (FULL_ACCESS_ADMINS.includes(u)) return true;
  return role === "superadmin";
}
function bolehAksesMenuAdmin(menuKey) {
  if (!isAdmin) return false;
  if (punyaAksesPenuhAdmin()) return true;
  return menuKey === "Jaringan";
}

function ekstrakPathStorage(rawVal) {
  const s = String(rawVal || "").trim();
  if (!s || s === "-" || /^(null|undefined)$/i.test(s)) return "";
  for (const marker of [`/storage/v1/object/public/${BUCKET}/`, `/storage/v1/object/sign/${BUCKET}/`]) {
    const idx = s.indexOf(marker);
    if (idx !== -1) return decodeURIComponent(s.slice(idx + marker.length).split("?")[0]);
  }
  if (/^https?:\/\//i.test(s)) return "";
  return s.replace(/^\/+/, "").replace(new RegExp(`^${BUCKET}/`, "i"), "");
}

function normalisasiUrlFoto(rawVal) {
  const path = ekstrakPathStorage(rawVal);
  if (path) {
    const c = signedFotoCache.get(path);
    return (c && c.exp > Date.now() + 30000) ? c.url : `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
  }
  const s = String(rawVal || "").trim();
  return /^https?:\/\//i.test(s) ? s : "";
}

async function ambilSignedUrlFoto(rawVal, expiresIn = 3600) {
  const path = ekstrakPathStorage(rawVal);
  if (!path) return isSafeUrl(rawVal) ? String(rawVal) : "";
  const now = Date.now(), cached = signedFotoCache.get(path);
  if (cached && cached.exp > now + 30000) return cached.url;
  try {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${encodedPath}`, {
      method: "POST", headers: { ...hGet, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn })
    });
    if (!res.ok) return "";
    const data = await res.json(), signedPart = data?.signedURL || data?.signedUrl || "";
    if (!signedPart) return "";
    const fullUrl = signedPart.startsWith("http") ? signedPart : `${SUPABASE_URL}/storage/v1${signedPart.startsWith("/") ? "" : "/"}${signedPart}`;
    signedFotoCache.set(path, { url: fullUrl, exp: now + expiresIn * 1000 });
    return fullUrl;
  } catch { return ""; }
}

function ambilFotoRow(row) {
  if (!row || typeof row !== "object") return "";
  for (const k of ["foto_selfie", "foto_url", "selfie_url", "photo_url", "foto", "selfie", "photo", "storage_path", "image_path"]) {
    const v = String(row[k] || "").trim();
    if (v && v !== "-" && !/^(null|undefined)$/i.test(v)) return v;
  }
  return "";
}

function buatTokenAcakAman() {
  try {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    if (window.crypto?.getRandomValues) {
      const arr = new Uint8Array(6); window.crypto.getRandomValues(arr);
      return Array.from(arr, b => b.toString(16).padStart(2, "0")).join("");
    }
  } catch {}
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const getShiftOptionsByBranch = bCode => {
  const b = String(bCode || "MMBC-BGR").toUpperCase();
  if (b === "SKJ") return ["Off", "Cuti", "On", "T", "TLT", "CD", "CL", "CN"];
  if (b === "MMBC-PDG") return ["Off", "Cuti", "S1", "S2", "M", "L", "T", "TLT", "CD", "CL", "CN"];
  return ["Off", "Cuti", "S1", "S2", "S3", "M", "L", "T", "TLT", "CD", "CL", "CN"];
};

const getShiftPillClass = codeVal => {
  const up = String(codeVal || "").trim().toUpperCase();
  if (up === "OFF" || up === "TLT") return "p-off";
  if (up === "CUTI" || up === "CN") return "p-cuti";
  if (up === "M") return "p-m";
  if (up === "L") return "p-l";
  if (up === "S2") return "p-s2";
  if (["CD", "CL", "T"].includes(up)) return "p-ket";
  if (up === "ON") return "p-on";
  return "p-s";
};

function isAkhirGrupJadwal(staffObj, idx, totalStaff, bCode) {
  if (idx + 1 >= totalStaff) return false;
  const up = String(bCode || "").toUpperCase();
  if (up === "MMBC-PDG") return (idx + 1) % 3 === 0;
  if (up === "MMBC-BGR") return Boolean(staffObj?.is_group_end);
  return (idx + 1) % 4 === 0;
}

function tentukanShiftDefaultPdg(staffObj, staffIndex0) {
  if (staffObj?.default_shift) return staffObj.default_shift;
  return (staffIndex0 % 2 === 1) ? "S2" : "S1";
}

function getPeriodeOktober(ymStr) {
  const [y, m] = String(ymStr || BULAN_MULAI_DROPDOWN).split("-").map(Number);
  const startYear = m >= 10 ? y : (y - 1);
  return { startYear, startDate: `${startYear}-10-01` };
}

function isHadirSahRow(jamMasuk, statusLabel = "", statusMode = "asli") {
  if (!jamMasuk) return false;
  const st = String(statusLabel || "").trim().toLowerCase();
  if (["tidak hadir", "alpha", "alpa", "cuti", "off", "libur", "izin", "sakit"].some(k => st === k || st.startsWith(k + " ") || st.includes("tidak hadir"))) return false;
  return statusMode === "hadir" || Boolean(jamMasuk);
}

function hitungMenitKerja(masuk, pulang, rehat = 0) {
  if (!masuk || !pulang) return 0;
  const [h1, m1] = String(masuk).split(":").map(Number), [h2, m2] = String(pulang).split(":").map(Number);
  if ([h1, m1, h2, m2].some(isNaN)) return 0;
  let a = h1 * 60 + m1, b = h2 * 60 + m2;
  if (b < a) b += 1440;
  return Math.max(0, (b - a) - Math.max(0, Number(rehat) || 0));
}

async function bacaJsonAman(res, fallbackMsg = "Respons server tidak valid.") {
  const txt = await res.text();
  if (!txt) return res.ok ? {} : { ok: false, pesan: `${fallbackMsg} (HTTP ${res.status})` };
  try { return JSON.parse(txt); } catch { return { ok: false, pesan: `${fallbackMsg} (HTTP ${res.status})` }; }
}

async function panggilRpcPublik(fnName, payload = {}) {
  try {
    const res = await api(`rpc/${fnName}`, { method: "POST", body: JSON.stringify(payload) });
    const data = await bacaJsonAman(res, `Gagal memanggil ${fnName}`);
    return !res.ok ? { ...(typeof data === "object" && data ? data : {}), status: false, ok: false, pesan: data?.message || data?.pesan || `Gagal memanggil ${fnName} (HTTP ${res.status}).` } : data;
  } catch { return { status: false, ok: false, pesan: "Gagal terhubung ke server Supabase." }; }
}

function muatSesiAdminMemori() {
  try { const o = JSON.parse(sessionStorage.getItem(ADMIN_SESS_KEY) || "null"); return (o?.username && o?.password) ? o : null; } catch { return null; }
}
function simpanSesiAdminMemori(username, password, role = "") {
  adminSession = { username, password, role };
  try { sessionStorage.setItem(ADMIN_SESS_KEY, JSON.stringify(adminSession)); } catch {}
}
function hapusSesiAdminMemori() {
  adminSession = null;
  try { sessionStorage.removeItem(ADMIN_SESS_KEY); } catch {}
}
async function rpcAdmin(fnName, payload = {}) {
  const sess = adminSession || muatSesiAdminMemori();
  if (!sess?.username || !sess?.password) return { ok: false, pesan: "Sesi admin tidak ditemukan. Silakan login ulang." };
  try {
    const res = await api(`rpc/${fnName}`, { method: "POST", body: JSON.stringify({ p_admin_username: sess.username, p_admin_password: sess.password, ...payload }) });
    const data = await bacaJsonAman(res, `Gagal memanggil RPC ${fnName}`);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) { isAdmin = false; hapusSesiAdminMemori(); }
      return { ok: false, pesan: data?.message || data?.pesan || `Gagal memanggil RPC ${fnName} (HTTP ${res.status}).` };
    }
    return (typeof data === "object" && data !== null && data.ok === false) ? { ok: false, pesan: data.pesan || data.message || `Aksi ${fnName} gagal.` } : data;
  } catch { return { ok: false, pesan: "Kesalahan jaringan saat memanggil RPC admin." }; }
}

function siapkanOpsiLokasiCabang(code) {
  const sel = $("lokasiSelect"); if (!sel) return;
  const opsi = isSkjCode(code) ? ["Kedai", "Lapangan"] : ["Kantor", "Lapangan"];
  sel.innerHTML = opsi.map(v => `<option value="${escAttr(v)}">${escAttr(v)}</option>`).join("");
  sel.value = opsi[0];
}

function isiSelectBulan(selectId, targetYm = "") {
  const sel = $(selectId); if (!sel) return;
  const [yStart, mStart] = BULAN_MULAI_DROPDOWN.split("-").map(Number), [yEnd, mEnd] = BULAN_AKHIR_DROPDOWN.split("-").map(Number);
  const list = []; let y = yStart, m = mStart;
  while (y < yEnd || (y === yEnd && m <= mEnd)) {
    list.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) { m = 1; y += 1; }
  }
  const preferred = targetYm || sel.value || BULAN_MULAI_DROPDOWN;
  sel.innerHTML = list.map(ym => `<option value="${escAttr(ym)}">${escAttr(namaBulanYm(ym))}</option>`).join("");
  sel.value = list.includes(preferred) ? preferred : BULAN_MULAI_DROPDOWN;
}

const siapkanSemuaDropdownBulan = (targetYm = BULAN_MULAI_DROPDOWN) =>
  ["fBulanSelect", "blnAdminSelect", "blnStafSelect"].forEach(id => isiSelectBulan(id, targetYm));

function togglePassVisibility(inputId, btnEl) {
  const inp = $(inputId); if (!inp) return;
  const hidden = inp.type === "password";
  inp.type = hidden ? "text" : "password";
  if (btnEl) btnEl.textContent = hidden ? "🙈" : "👁️";
}
function resetPassInputs() {
  ["aksesPassInput","cabPass","inPass"].forEach(id => { const el=$(id); if(el) el.type="password"; });
  document.querySelectorAll(".pass-eye-btn").forEach(b => { b.textContent="👁️"; });
}

function renderMmbcBadgeSvg(sizeClass = "") {
  const cls = ["mmbc-svg-wrap", sizeClass].filter(Boolean).join(" ");
  return `<div class="${cls}"><svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Logo MMBC">
    <circle cx="100" cy="100" r="98" fill="#ffffff" />
    <g fill="#2b3896">
      <circle cx="100" cy="36" r="10.5"/><circle cx="100" cy="60" r="8.2"/><circle cx="100" cy="78" r="5.6"/>
      <circle cx="52" cy="56" r="9.6"/><circle cx="67" cy="73" r="7.4"/><circle cx="80" cy="87" r="5.2"/>
      <circle cx="148" cy="56" r="9.6"/><circle cx="133" cy="73" r="7.4"/><circle cx="120" cy="87" r="5.2"/>
      <circle cx="30" cy="144" r="9.2"/><circle cx="48" cy="144" r="7.2"/><circle cx="62" cy="144" r="5.2"/>
      <circle cx="170" cy="144" r="9.2"/><circle cx="152" cy="144" r="7.2"/><circle cx="138" cy="144" r="5.2"/>
    </g>
    <text x="100" y="125" fill="#e11d2a" font-family="Arial Black, Segoe UI, sans-serif" font-size="37" font-weight="900" text-anchor="middle" letter-spacing="1.5">MMBC</text>
  </svg></div>`;
}
function renderSkjBadgeSvg(sizeClass = "") {
  const cls = ["skj-svg-wrap", sizeClass].filter(Boolean).join(" ");
  return `<div class="${cls}"><svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Logo SKJ Sri Kumbang Jati">
    <defs><path id="skjArcTop" d="M 34 100 A 66 66 0 0 1 166 100" /><path id="skjArcBot" d="M 24 100 A 76 76 0 0 0 176 100" /></defs>
    <circle cx="100" cy="100" r="96" fill="#1e293b" stroke="#0f172a" stroke-width="4" />
    <circle cx="100" cy="100" r="85" fill="#facc15" />
    <text fill="#dc2626" font-family="Arial, sans-serif" font-size="16.5" font-weight="900" letter-spacing="1.2"><textPath href="#skjArcTop" startOffset="50%" text-anchor="middle">ABSENSI QR</textPath></text>
    <g transform="translate(52,58)" fill="#dc2626" stroke="#dc2626" stroke-linejoin="round">
      <path d="M48 8 C34 22, 16 28, 3 24 C10 33, 21 36, 33 34 L33 56 L63 56 L63 34 C75 36, 86 33, 93 24 C80 28, 62 22, 48 8 Z" />
      <path d="M18 32 C11 38, 5 41, 0 39 C6 45, 13 47, 22 45" fill="none" stroke-width="3.2" />
      <path d="M78 32 C85 38, 91 41, 96 39 C90 45, 83 47, 74 45" fill="none" stroke-width="3.2" />
      <rect x="38" y="38" width="20" height="18" rx="2" fill="#facc15" stroke="none" /><rect x="44" y="42" width="8" height="14" fill="#dc2626" stroke="none" />
      <rect x="14" y="40" width="12" height="14" rx="1.5" fill="#facc15" stroke="none" /><rect x="70" y="40" width="12" height="14" rx="1.5" fill="#facc15" stroke="none" />
      <rect x="8" y="56" width="80" height="3.5" stroke="none" />
    </g>
    <text x="100" y="133" fill="#dc2626" font-family="Arial, sans-serif" font-size="22" font-weight="900" text-anchor="middle" letter-spacing="1">SKJ</text>
    <text fill="#dc2626" font-family="Arial, sans-serif" font-size="11.2" font-weight="900" letter-spacing="0.8"><textPath href="#skjArcBot" startOffset="50%" text-anchor="middle">SRI KUMBANG JATI</textPath></text>
  </svg></div>`;
}
function renderLogoMark(code, sizeClass = "") {
  const up = String(code || "").toUpperCase();
  if (up === "SKJ") return renderSkjBadgeSvg(sizeClass);
  if (up === "MMBC-BGR" || up === "MMBC-PDG") return renderMmbcBadgeSvg(sizeClass);
  return `<div class="${["logo-badge",sizeClass].filter(Boolean).join(" ")}"><div class="logo-inner"><span class="logo-main-txt">QR</span><span class="logo-sub-txt">Absensi</span></div></div>`;
}
const renderBranchLogoBadge = code => {
  const up = String(code || "MMBC-BGR").toUpperCase();
  return `<div class="admin-branch-logo">${renderLogoMark(up,"sm")}<span class="admin-branch-title">${escAttr(up)}</span><span class="admin-branch-sub">${escAttr(CAPSUP_CABANG[up]||up)}</span></div>`;
};

function renderMenuAnimatedIcon(menuKey) {
  if (menuKey === "Scan") return `<span class="menu-anim-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" stroke="#2563eb" stroke-width="2" stroke-linecap="round"/><rect x="7.5" y="7.5" width="3.5" height="3.5" rx="0.7" fill="#0f296b"/><rect x="13" y="7.5" width="3.5" height="3.5" rx="0.7" fill="#0f296b"/><rect x="7.5" y="13" width="3.5" height="3.5" rx="0.7" fill="#0f296b"/><line class="scan-line" x1="3.5" y1="12" x2="20.5" y2="12" stroke="#eab308" stroke-width="2" stroke-linecap="round"/></svg></span>`;
  if (menuKey === "Rekap") return `<span class="menu-anim-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="4" y="3.5" width="16" height="17" rx="2.5" stroke="#1d4ed8" stroke-width="1.9" fill="#eff6ff"/><line class="log-bar-1" x1="8" y1="8.5" x2="16" y2="8.5" stroke="#0f296b" stroke-width="2" stroke-linecap="round"/><line class="log-bar-2" x1="8" y1="12.5" x2="15" y2="12.5" stroke="#2563eb" stroke-width="2" stroke-linecap="round"/><line x1="8" y1="16.5" x2="13" y2="16.5" stroke="#64748b" stroke-width="2" stroke-linecap="round"/></svg></span>`;
  if (menuKey === "Jadwal") return `<span class="menu-anim-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><g class="cal-body"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="#ffffff" stroke="#1d4ed8" stroke-width="1.9"/><path d="M3.5 9.5H20.5" stroke="#1d4ed8" stroke-width="1.8"/><path d="M8 3v3.5M16 3v3.5" stroke="#0284c7" stroke-width="2" stroke-linecap="round"/><rect x="7" y="12" width="3" height="2.5" rx="0.6" fill="#2563eb"/><rect x="11" y="12" width="3" height="2.5" rx="0.6" fill="#16a34a"/><rect x="15" y="12" width="2.5" height="2.5" rx="0.6" fill="#f59e0b"/><rect x="7" y="16" width="3" height="2.2" rx="0.6" fill="#64748b"/><rect x="11" y="16" width="3" height="2.2" rx="0.6" fill="#2563eb"/></g></svg></span>`;
  return `<span class="menu-anim-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="4.5" y="3.5" width="15" height="17" rx="2.5" fill="#fff7ed" stroke="#ea580c" stroke-width="1.9"/><line x1="8" y1="8" x2="16" y2="8" stroke="#9a3412" stroke-width="1.8" stroke-linecap="round"/><line x1="8" y1="11.5" x2="14" y2="11.5" stroke="#9a3412" stroke-width="1.8" stroke-linecap="round"/><circle class="cuti-check" cx="15.5" cy="16.5" r="4" fill="#ea580c"/><path class="cuti-check" d="M13.8 16.5l1.2 1.2 2.2-2.3" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
}

const syncMenuCabangIcons = () => document.querySelectorAll("#scrStaf .staf-tabs-4 [data-menu-icon]").forEach(el => { el.innerHTML = renderMenuAnimatedIcon(el.getAttribute("data-menu-icon") || "Scan"); });
function mountStaticBranchLogos() {
  if ($("berandaBgrLogoWrap")) $("berandaBgrLogoWrap").innerHTML = renderMmbcBadgeSvg("");
  if ($("berandaSkjLogoWrap")) $("berandaSkjLogoWrap").innerHTML = renderSkjBadgeSvg("");
  if ($("berandaPdgLogoWrap")) $("berandaPdgLogoWrap").innerHTML = renderMmbcBadgeSvg("");
  syncMenuCabangIcons();
}

const renderAnimasiMasukSvg = () => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Animasi Semangat Absen Masuk">
  <ellipse cx="60" cy="111" rx="28" ry="5" fill="#cbd5e1" opacity="0.65" />
  <g class="anim-semangat-wrap">
    <path d="M18 44 Q12 52 17 60" fill="none" stroke="#1e293b" stroke-width="2.5" stroke-linecap="round" /><path d="M102 44 Q108 52 103 60" fill="none" stroke="#1e293b" stroke-width="2.5" stroke-linecap="round" />
    <path d="M49 82 L31 99 L37 104 L55 86 Z" fill="#1e293b" stroke="#0f172a" stroke-width="2" /><path d="M24 98 L36 105 L31 110 L20 103 Z" fill="#0f172a" />
    <path d="M71 82 L88 94 L83 100 L66 86 Z" fill="#1e293b" stroke="#0f172a" stroke-width="2" /><path d="M84 93 L97 99 L93 105 L81 98 Z" fill="#0f172a" />
    <g class="arm-left-anim"><path d="M44 57 L24 34 L30 29 L49 51 Z" fill="#253868" stroke="#0f172a" stroke-width="2" /><circle cx="24" cy="30" r="7.5" fill="#fdba74" stroke="#0f172a" stroke-width="2" /></g>
    <g class="arm-right-anim"><path d="M76 57 L96 34 L90 29 L71 51 Z" fill="#253868" stroke="#0f172a" stroke-width="2" /><circle cx="96" cy="30" r="7.5" fill="#fdba74" stroke="#0f172a" stroke-width="2" /></g>
    <path d="M43 53 L77 53 L81 84 L39 84 Z" fill="#253868" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round" />
    <polygon points="52,53 68,53 60,76" fill="#ffffff" stroke="#0f172a" stroke-width="1.6" /><polygon points="58,55 62,55 64,73 60,78 56,73" fill="#2563eb" stroke="#0f172a" stroke-width="1.4" />
    <rect x="40" y="79" width="40" height="5" rx="1.5" fill="#1e293b" /><rect x="57" y="79" width="6" height="5" fill="#eab308" />
    <circle cx="60" cy="39" r="18" fill="#fdba74" stroke="#0f172a" stroke-width="2.2" /><path d="M41 35 C41 18, 79 18, 79 35 C75 27, 67 25, 60 28 C53 24, 46 27, 41 35 Z" fill="#1e293b" stroke="#0f172a" stroke-width="2" />
    <circle cx="53.5" cy="38" r="2.6" fill="#0f172a" /><circle cx="66.5" cy="38" r="2.6" fill="#0f172a" />
    <path d="M49 44 C52 54, 68 54, 71 44 Z" fill="#e11d48" stroke="#0f172a" stroke-width="2" /><path d="M50 44 L70 44 L69 47.5 L51 47.5 Z" fill="#ffffff" />
  </g>
</svg>`;

const renderAnimasiRumahIndahSvg = () => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Animasi Rumah Indah Pulang Kerja">
  <rect x="0" y="92" width="120" height="28" rx="8" fill="#bbf7d0" /><circle cx="96" cy="24" r="10" fill="#fde047" opacity="0.9" />
  <g class="rumah-indah-wrap">
    <rect x="16" y="72" width="5" height="22" rx="2" fill="#78350f" /><circle cx="18.5" cy="64" r="11" fill="#16a34a" /><circle cx="12" cy="68" r="8" fill="#22c55e" /><circle cx="25" cy="68" r="8" fill="#22c55e" />
    <rect x="34" y="54" width="54" height="40" rx="4" fill="#fffbeb" stroke="#0f172a" stroke-width="2" /><rect x="72" y="28" width="8" height="16" rx="1.5" fill="#2563eb" stroke="#0f172a" stroke-width="1.8" />
    <polygon points="27,56 61,27 95,56" fill="#2563eb" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round" /><rect x="55" y="66" width="13" height="28" rx="2" fill="#92400e" stroke="#0f172a" stroke-width="1.8" /><circle cx="65" cy="81" r="1.5" fill="#fde047" />
    <g class="jendela-glow"><rect x="40" y="64" width="10" height="10" rx="2" fill="#fde047" stroke="#0f172a" stroke-width="1.6" /><rect x="73" y="64" width="10" height="10" rx="2" fill="#fde047" stroke="#0f172a" stroke-width="1.6" /></g>
    <polygon points="56,94 66,94 70,112 52,112" fill="#fde68a" />
  </g>
</svg>`;

function updateCopyrightYear() {
  const el = $("tahunCopyright"), cur = new Date().getFullYear();
  if (el) el.textContent = cur > 2026 ? `2026-${cur}` : "2026";
}

const setTahapScanner = tahap => {
  $("panelScannerCard").style.display = tahap === "scan" ? "block" : "none";
  $("panelSelfieCard").style.display = tahap === "scan" ? "none" : "block";
};

function bunyiChimeBandara() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    audioCtx ||= new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    [{ freq: 523.25, start: 0.00, dur: 0.42 }, { freq: 659.25, start: 0.24, dur: 0.42 }, { freq: 783.99, start: 0.48, dur: 0.72 }].forEach(n => {
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = "sine"; osc.frequency.setValueAtTime(n.freq, audioCtx.currentTime + n.start);
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime + n.start);
      gain.gain.linearRampToValueAtTime(0.16, audioCtx.currentTime + n.start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + n.start + n.dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + n.start); osc.stop(audioCtx.currentTime + n.start + n.dur + 0.05);
    });
  } catch {}
}

function pilihSuaraPerempuanId() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;
  const femaleKeywords = ["female", "wanita", "perempuan", "gadis", "damayanti", "siti", "ayu", "putri", "samantha", "zira", "aria", "jenny", "google indonesia"];
  const idVoices = voices.filter(v => String(v.lang || "").toLowerCase().startsWith("id"));
  const pool = idVoices.length ? idVoices : voices;
  return pool.find(v => femaleKeywords.some(k => String(v.name || "").toLowerCase().includes(k))) || idVoices[0] || voices[0] || null;
}

function ucapkanPengumumanBandara(jenis) {
  const isPulang = jenis === "pulang";
  const kalimat = isPulang ? "Absen pulang berhasil. Selamat menuju rumah indah dan hati-hati di jalan!" : "Absensi masuk berhasil. Selamat bekerja dan semangat!";
  bunyiChimeBandara();
  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    setTimeout(() => {
      try {
        const utter = new SpeechSynthesisUtterance(kalimat);
        utter.lang = "id-ID"; utter.rate = 0.94; utter.pitch = 1.18; utter.volume = 1.0;
        const voice = pilihSuaraPerempuanId(); if (voice) utter.voice = voice;
        window.speechSynthesis.speak(utter);
      } catch {}
    }, 720);
  } catch {}
}

if ("speechSynthesis" in window && typeof window.speechSynthesis.addEventListener === "function") {
  window.speechSynthesis.addEventListener("voiceschanged", () => { window.speechSynthesis.getVoices(); });
}
const putarUlangPengumumanBandara = () => ucapkanPengumumanBandara(lastAnnouncementJenis);

function tampilkanNotifSukses(jenis, pesanServer) {
  lastAnnouncementJenis = jenis === "pulang" ? "pulang" : "masuk";
  const isPulang = lastAnnouncementJenis === "pulang", stage = $("suksesAnimStage");
  if (stage) { stage.className = `anim-stage ${isPulang ? "pulang-stage" : "masuk-stage"}`; stage.innerHTML = isPulang ? renderAnimasiRumahIndahSvg() : renderAnimasiMasukSvg(); }
  if ($("suksesAnnouncementText")) $("suksesAnnouncementText").textContent = isPulang ? "Rumah Indah · Selamat Pulang" : "Selamat Bekerja & Semangat";
  $("suksesCabangLabel").textContent = CAPSUP_CABANG[cabang] || labelCabang || cabang;
  $("suksesJudul").textContent = isPulang ? "Absen Pulang Berhasil!" : "Absensi Masuk Berhasil!";
  $("suksesPesan").textContent = isPulang ? (pesanServer || "Selamat pulang ke rumah indah dan hati-hati di perjalanan.") : (pesanServer || "Selamat bekerja dan semangat menjalankan tugas hari ini.");
  $("suksesMeta").innerHTML = `<div><b>Staf:</b> ${escAttr(namaStafAktif||"-")}</div><div><b>Cabang:</b> ${escAttr(labelCabang||cabang)}</div><div><b>Lokasi:</b> ${escAttr(getLokasiAktif())}</div><div><b>Waktu:</b> ${escAttr(waktuWibSingkat())} WIB</div>`;
  $("modalSuksesAbsen").classList.add("open");
  ucapkanPengumumanBandara(lastAnnouncementJenis);
}

async function tutupNotifSukses() {
  try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch {}
  $("modalSuksesAbsen").classList.remove("open");
  qrKode=""; namaStafAktif=""; blobFoto=null; fotoSudahDiambil=false;
  if ($("scrStaf")?.classList.contains("active") && cabang) await kembaliKeMenuCabang();
}

const keLogHarianDariNotif = async () => {
  try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch {}
  $("modalSuksesAbsen").classList.remove("open");
  await tabStaf("Rekap");
};

const ambilSemuaKoreksi = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KOREKSI_KEY)||"{}")||{}; } catch { return {}; } };
const getKoreksiRow = (code, tgl) => ambilSemuaKoreksi()[`${normCode(code)}_${normDate(tgl)}`] || null;
const ambilDaftarHapusLokal = () => { try { return JSON.parse(localStorage.getItem(STORAGE_HAPUS_KEY)||"{}")||{}; } catch { return {}; } };
const simpanDaftarHapusLokal = obj => { try { localStorage.setItem(STORAGE_HAPUS_KEY, JSON.stringify(obj||{})); } catch {} };
const isRowDihapusLokal = (code, tgl) => Boolean(ambilDaftarHapusLokal()[`${normCode(code)}_${normDate(tgl)}`]);
const tandaiRowDihapusLokal = (code, tgl) => { const m = ambilDaftarHapusLokal(); m[`${normCode(code)}_${normDate(tgl)}`] = true; simpanDaftarHapusLokal(m); };

function getAuthCabangObj(bCode) {
  const code = normCode(bCode); if (!code) return null;
  try {
    const obj = JSON.parse(localStorage.getItem(`cab_auth_${code}`) || "null");
    return (obj && obj.ok === true && normCode(obj.branchCode) === code) ? obj : null;
  } catch { return null; }
}
const perbaruiLinkWa = () => {
  const pesanWa = ["Halo Admin Absensi QR,", "", "Pengajuan Cuti berikut detailnya:", "", "• Nama Staff : ", "• Cabang : ", "• Tanggal Cuti : ", "• Keperluan : (opsional)", "", "Mohon dibantu update jadwalnya. Terima kasih."].join("\n");
  if ($("btnBantuanWaBeranda")) $("btnBantuanWaBeranda").href = `https://wa.me/${CS_WA_NUMBER}?text=${encodeURIComponent(pesanWa)}`;
};
const punyaAksesCabang = bCode => isAdmin || Boolean(getAuthCabangObj(bCode));
async function kunciCabangAktif() {
  if (!cabang) return; await hentikanKameraSelfie();
  try { sessionStorage.removeItem(`cab_auth_${cabang}`); localStorage.removeItem(`cab_auth_${cabang}`); localStorage.removeItem(`abs_cache_${cabang}`); } catch {}
  perbaruiBadgeCabang(); keBeranda();
}
function perbaruiBadgeCabang() {
  ["MMBC-BGR","SKJ","MMBC-PDG"].forEach(code => {
    const el = $(`statusCache-${code}`); if (!el) return;
    const ok = punyaAksesCabang(code);
    el.textContent = ok ? "🔓 Login Aktif" : "🔒 Perlu Login";
    el.className = "badge-lock" + (ok ? " badge-open" : "");
  });
}
function klikCabang(code, label) {
  if (punyaAksesCabang(code)) return bukaHalamanCabang(code, label);
  pendingCabang = { code, label };
  if ($("cabLoginLogoWrap")) $("cabLoginLogoWrap").innerHTML = renderLogoMark(code, "sm");
  $("judulLoginCabang").textContent = `Login ${label}`;
  $("cabUser").value=""; $("cabPass").value=""; $("cabLoginErr").style.display="none";
  resetPassInputs(); $("modalCabangLogin").classList.add("open"); setTimeout(() => $("cabUser").focus(), 50);
}
const tutupLoginCabang = () => { pendingCabang = null; resetPassInputs(); $("modalCabangLogin").classList.remove("open"); };
async function submitLoginCabang() {
  if (!pendingCabang) return;
  const { code, label } = pendingCabang, u = $("cabUser").value.trim(), p = $("cabPass").value, e = $("cabLoginErr");
  e.style.display = "none";
  if (!u || !p) { e.style.display = "block"; e.textContent = "Username dan password wajib diisi."; return; }
  const data = await panggilRpcPublik("verifikasi_login_app", { p_username:u, p_password:p, p_scope:"branch", p_branch_code:code });
  if (data?.ok) {
    localStorage.setItem(`cab_auth_${code}`, JSON.stringify({ ok: true, branchCode: code, user: data.username || u, role: data.role || "branch", loginAt: Date.now() }));
    perbaruiBadgeCabang(); tutupLoginCabang(); bukaHalamanCabang(code, label);
  } else { e.style.display = "block"; e.textContent = data?.pesan || `Username/password ${label} salah.`; }
}

async function bukaFoto(rawUrlOrPath, caption = "") {
  const path = ekstrakPathStorage(rawUrlOrPath);
  $("fotoCaption").textContent = `${caption || "Foto Selfie"} · Memuat foto...`;
  $("fotoBesarImg").onload = null; $("fotoBesarImg").onerror = null; $("fotoBesarImg").src = "";
  $("modalFoto").classList.add("open");
  const finalUrl = path ? await ambilSignedUrlFoto(path, 3600) : normalisasiUrlFoto(rawUrlOrPath);
  if (!isSafeUrl(finalUrl)) { $("fotoCaption").textContent = `${caption || "Foto Selfie"} · Gagal memuat akses sementara (cek policy SELECT bucket ${BUCKET}).`; return; }
  $("fotoBesarImg").onload = () => { $("fotoCaption").textContent = caption || "Foto Selfie Absensi"; };
  $("fotoBesarImg").onerror = () => { $("fotoCaption").textContent = `${caption || "Foto Selfie"} · Gagal memuat gambar (cek izin bucket ${BUCKET} di Supabase).`; };
  $("fotoBesarImg").src = finalUrl;
}
const tutupFoto = () => { $("fotoBesarImg").onload = null; $("fotoBesarImg").onerror = null; $("modalFoto").classList.remove("open"); $("fotoBesarImg").src = ""; };
const renderFotoAdminCell = (rawUrlOrPath, nama, tgl) => {
  const hasFoto = Boolean(ekstrakPathStorage(rawUrlOrPath) || isSafeUrl(normalisasiUrlFoto(rawUrlOrPath)));
  if (!hasFoto) return `<span class="pill">-</span>`;
  const cap = `${nama || "-"} · ${tgl || ""}`;
  return `<button type="button" class="thumb-btn" title="Klik untuk memperbesar foto" data-foto-open="${escAttr(rawUrlOrPath)}" data-foto-cap="${escAttr(cap)}"><img data-foto-raw="${escAttr(rawUrlOrPath)}" src="" alt="Selfie ${escAttr(nama||"Staf")}" loading="lazy" /></button>`;
};

const qrMilikCabang = (code, b) => (PREFIX_CABANG[b]||[]).some(p => normCode(code).startsWith(p));
function cocokCabang(row, code) {
  if (!code) return true;
  const c = normCode(code), cb = String(row?.cabang||row?.branch_code||row?.branch_name||"").toLowerCase().trim(), id = normCode(row?.id_staf||row?.staff_code||"");
  const isPdg = cb.includes("padang")||cb.includes("pdg")||id.startsWith("PDG"), isSkj = cb.includes("skj")||id.startsWith("SKJ");
  if (c === "MMBC-PDG") return isPdg;
  if (c === "SKJ") return isSkj;
  if (c === "MMBC-BGR") return !(isPdg || isSkj) && (cb.includes("bogor")||cb.includes("bgr")||id.startsWith("MMBC")||id.startsWith("BGR")||cb==="mmbc");
  return true;
}

async function resetSesiCabang() {
  await hentikanKameraSelfie();
  try { if (cabang) localStorage.removeItem(`abs_cache_${cabang}`); } catch {}
  qrKode=""; namaStafAktif=""; blobFoto=null; fotoSudahDiambil=false;
  $("namaStafSaja").textContent="-"; siapkanOpsiLokasiCabang(cabang);
  $("canvasPreview").style.display="none"; $("btnUlangFoto").style.display="none";
  setTahapScanner("scan"); await bukaKamera();
}
function setTema(code) {
  const up = String(code || "").toUpperCase();
  document.body.classList.toggle("theme-skj", up === "SKJ");
  $("topSubTitle").textContent = CAPSUP_CABANG[up] ? `${CAPSUP_CABANG[up]} · Absensi Terpadu Scan QR & Selfie Live` : "Scan QR & Selfie";
  syncMenuCabangIcons(); perbaruiLinkWa();
}
function showScr(id) {
  ["scrCabang","scrStaf","scrAdmin"].forEach(s => $(s).classList.toggle("active", s === id));
  const tampilTopbar = (id === "scrCabang" || id === "scrAdmin");
  $("globalTopbar").style.display = tampilTopbar ? "flex" : "none";
  $("btnBack").style.display = "none";
  $("cutiLeftRow").style.display = id === "scrCabang" ? "flex" : "none";
  $("navAdmin").style.display = id === "scrCabang" ? "inline-flex" : "none";
}
async function keBeranda() {
  await tutupKamera(); await hentikanKameraSelfie();
  cabang=""; qrKode=""; namaStafAktif=""; setTema(""); showScr("scrCabang");
  mountStaticBranchLogos(); perbaruiBadgeCabang(); muatCabang();
}
const tutupLogin = () => { resetPassInputs(); $("modalLogin").classList.remove("open"); };
function logoutAdmin() { isAdmin = false; hapusSesiAdminMemori(); keBeranda(); }

const tampilkanIpKeUi = () => { if($("lblIpTerdeteksi")) $("lblIpTerdeteksi").textContent = ipPublik || "Tidak terdeteksi"; };
async function ambilIp() {
  try { const d = await (await fetch("https://api.ipify.org?format=json")).json(); ipPublik = (d.ip || "").trim(); } catch { ipPublik = ""; }
  tampilkanIpKeUi(); return ipPublik;
}
async function refreshIpTerdeteksi() { if($("lblIpTerdeteksi")) $("lblIpTerdeteksi").textContent = "Mengecek..."; await ambilIp(); }

async function muatInfoWifiCabang(code) {
  const banner = $("wifiLockBanner");
  const lblNet = $("lblJaringanCabang");
  const lblHint = $("lblPanduanWifiCabang");
  const lblIpSub = $("lblIpCabangDetail");
  if (!banner) return;

  if (isUserBypassAktif(code)) {
    banner.style.display = "block";
    banner.classList.remove("cellular-alert");
    if (lblNet) lblNet.textContent = "Mode Bypass Seluler Aktif";
    if (lblHint) lblHint.textContent = "Akses bypass aktif: Anda dapat melakukan absensi QR masuk & pulang menggunakan data seluler meskipun Kunci IP aktif.";
    if (lblIpSub) lblIpSub
