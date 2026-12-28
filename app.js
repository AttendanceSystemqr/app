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
const hGet = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` };
const hPost = { ...hGet, "Content-Type": "application/json" };

const ADMIN_MENU_META = {
  Jaringan: { title: "Jaringan & IP", desc: "Atur mode akses jaringan & perbarui IP Wi-Fi aktif (IP kantor / publik), ." },
  Jadwal: { title: "Jadwal Bulanan", desc: "Update Cuti, Libur Staff & Absensi Hari ini." },
  Rekap: { title: "Rekap & Jam Kerja", desc: "Lihat rekap bulanan per staf, rincian absen masuk & pulang, dan export Excel." },
  Akses: { title: "Reset Password", desc: "Atur atau reset username dan password login pada tabel app_users." },
  Qr: { title: "QR Code", desc: "Tampilkan atau cetak QR Code staf aktif." },
  Storage: { title: "Alarm Storage", desc: "Pantau persentase sisa penyimpanan (bucket selfie-absensi) dan database Supabase." }
};

let cabang="", labelCabang="", pendingCabang=null, qrKode="", namaStafAktif="", genderStafAktif="", ipPublik="", blobFoto=null, scanner=null, scanning=false, isAdmin=false;
let adminSession=null, selfieStream=null, fotoSudahDiambil=false, audioCtx=null;
let mapCabang={}, daftarWifi=[], gridAdminCache={branch:"MMBC-BGR",ym:"",days:31,staff:[],map:{},telat:{},hadirSet:new Set()}, editTarget=null;
let backupJadwalBulan=null, isSavingGrid=false, kuasAktif="LOCK", isDraggingKuas=false, pendingPaintMap={};
let rekapBulanCache={cabang:"MMBC-BGR",ym:"",labelBln:"",isSkj:false,tarif:0,staffSummary:[],absenRows:[]};
let lastAnnouncementJenis="masuk", stafGridDataCache=null;
let stafRekapCache=[];
const signedFotoCache = new Map();

const $ = id => document.getElementById(id);
const tglWib = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const waktuWibSingkat = () => new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
const setBox = (id, msg, cls="") => { const el=$(id); if(el){ el.style.display="block"; el.className="box "+cls; el.textContent=msg; } };

/**
 * Helper kirim alert ke Supabase system_alerts -> diteruskan Webhook -> ntfy di HP
 * Fire-and-forget agar tidak mengganggu proses absensi / UI user.
 */
function kirimSystemAlert({
  event_type,
  severity = "warning",
  branch_code = null,
  staff_name = null,
  client_ip = null,
  title = "Alert Sistem Absensi",
  message = "",
  metadata = {}
}) {
  try {
    api("system_alerts", {
      method: "POST",
      body: JSON.stringify({
        event_type,
        severity,
        branch_code,
        staff_name,
        client_ip: client_ip || ipPublik || null,
        title,
        message,
        metadata: {
          ...metadata,
          waktu_wib: waktuWibSingkat(),
          user_agent: navigator.userAgent,
          url: window.location.pathname
        }
      })
    }).catch(() => {});
  } catch (err) {
    console.warn("Gagal kirim system alert:", err);
  }
}

/**
 * Helper khusus: kirim notif ntfy jika user "andri" atau "esa" mengedit jadwal bulanan.
 * Panggil fungsi ini dari admin-panel.js saat jadwal bulanan disimpan.
 */
function kirimNotifEditJadwalJikaAndriEsa({
  branch_code = "",
  ym = "",
  staff_name = "",
  work_date = "",
  old_code = "",
  new_code = "",
  detail = ""
} = {}) {
  const pelaku = String(getPelakuEdit() || "").trim();
  const pelakuLow = pelaku.toLowerCase();
  if (!pelakuLow.includes("andri") && !pelakuLow.includes("esa")) return;

  const namaCabang = CAPSUP_CABANG[String(branch_code || "").toUpperCase()] || branch_code || "-";
  const infoPerubahan = detail
    ? detail
    : (work_date ? `Tgl ${work_date}: ${old_code || "-"} -> ${new_code || "-"}` : `Bulan ${ym || "-"}`);

  kirimSystemAlert({
    event_type: "jadwal_edit_alert",
    severity: "info",
    branch_code: branch_code || null,
    staff_name: staff_name || null,
    client_ip: ipPublik || null,
    title: `Edit Jadwal oleh ${pelaku} (${namaCabang})`,
    message: `${pelaku} mengubah jadwal bulanan${staff_name ? ` untuk ${staff_name}` : ""}. ${infoPerubahan}`,
    metadata: { pelaku, ym, work_date, old_code, new_code }
  });
}

function ucapkanSuaraGagal() {
  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    setTimeout(() => {
      try {
        const utter = new SpeechSynthesisUtterance("Absensi Kamu Gagal, silahkan coba lagi");
        utter.lang = "id-ID";
        utter.rate = 0.96;
        utter.pitch = 1.05;
        utter.volume = 1.0;
        const voice = pilihSuaraPerempuanId();
        if (voice) utter.voice = voice;
        window.speechSynthesis.speak(utter);
      } catch {}
    }, 150);
  } catch {}
}
function tampilkanInfo(pesan, badge = "Informasi") {
  let teks = String(pesan || "Terjadi kesalahan.").trim();
  let judul = "";
  const box = document.querySelector("#modalInfo .modal-box");
  const isJadwalGagal = /status jadwal kamu di Absensi hari ini:\s*(cuti|off|libur)/i.test(teks);

  if (box) box.classList.toggle("info-gagal", isJadwalGagal);

  if (isJadwalGagal) {
    const status = (teks.split(":")[1] || "Off").trim();
    judul = "";
    badge = "Absen Gagal !!!";
    if ($("infoModalPesan")) {
      $("infoModalPesan").innerHTML =
        `<div class="status-gagal-tebal">Status jadwal kamu hari ini adalah</div>` +
        `<span class="status-gagal-nilai">${escAttr(status)}</span>` +
        `<div style="margin-top:10px;font-size:12.5px;color:#334155">Silakan info admin untuk penyesuaian jadwal atau jika ada kekeliruan.</div>`;
    }
    ucapkanSuaraGagal();
  } else {
    if ($("infoModalPesan")) $("infoModalPesan").textContent = teks;
  }

  if ($("infoModalBadge")) $("infoModalBadge").textContent = badge;
  if ($("infoModalJudul")) $("infoModalJudul").textContent = judul;
  $("modalInfo")?.classList.add("open");
}
const tutupModalInfo = () => {
  try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch {}
  $("modalInfo")?.classList.remove("open");
};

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
const bersihEmojiStatus = s => String(s ?? "")
  .replace(/[✅❌☑️✔️✖️⚠️🚨]/g, "")
  .replace(/\s+/g, " ")
  .trim();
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
function getRoleAdmin() {
  return String(adminSession?.role || "").toLowerCase();
}

function getBranchAdmin() {
  return String(adminSession?.branchCode || adminSession?.branch_code || "").toUpperCase();
}

function punyaAksesPenuhAdmin() {
  return ["supermaster", "master"].includes(getRoleAdmin());
}

function isAdminJadwalSkj() {
  return getRoleAdmin() === "admin" && getBranchAdmin() === "SKJ";
}

function bolehAksesMenuAdmin(menuKey) {
  const role = getRoleAdmin();
  if (["supermaster", "master"].includes(role)) return true;
  if (isAdminJadwalSkj()) return menuKey === "Jadwal";
  if (role === "admin") return menuKey === "Jaringan";
  return false;
}

function bolehEditRekapAbsen() {
  return getRoleAdmin() === "supermaster";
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
  if (b === "MMBC-PDG") return ["Off", "Cuti", "S1", "S2", "M", "L", "T", "TLT", "CD", "CL", "CN", "A"];
  return ["Off", "Cuti", "S1", "S2", "S3", "M", "L", "T", "TLT", "CD", "CL", "CN", "A"];
};

const getShiftPillClass = codeVal => {
  const up = String(codeVal || "").trim().toUpperCase();
  if (up === "OFF" || up === "TLT") return "p-off";
  if (up === "A") return "p-alfa";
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
function simpanSesiAdminMemori(username, password, role = "", branchCode = "") {
  adminSession = { username, password, role, branchCode };
  try {
    sessionStorage.setItem(ADMIN_SESS_KEY, JSON.stringify({ username, role, branchCode }));
  } catch {}
}
function hapusSesiAdminMemori() {
  adminSession = null;
  try { sessionStorage.removeItem(ADMIN_SESS_KEY); } catch {}
}
async function rpcAdmin(fnName, payload = {}) {
  const sess = adminSession || muatSesiAdminMemori();
  if (!sess?.username || !sess?.password) return { ok: false, pesan: "Sesi admin tidak ditemukan. Silakan login ulang." };
  try {
    const authPayload = fnName === "admin_edit_absen"
      ? { p_username: sess.username, p_password: sess.password }
      : { p_admin_username: sess.username, p_admin_password: sess.password };

    const res = await api(`rpc/${fnName}`, {
      method: "POST",
      body: JSON.stringify({ ...authPayload, ...payload })
    });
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

const ICON_EYE_SVG = `<svg class="ui-icon" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const ICON_EYE_OFF_SVG = `<svg class="ui-icon" viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

function togglePassVisibility(inputId, btnEl) {
  const inp = $(inputId); if (!inp) return;
  const hidden = inp.type === "password";
  inp.type = hidden ? "text" : "password";
  if (btnEl) btnEl.innerHTML = hidden ? ICON_EYE_OFF_SVG : ICON_EYE_SVG;
}
function resetPassInputs() {
  ["aksesPassInput","cabPass","inPass"].forEach(id => { const el=$(id); if(el) el.type="password"; });
  document.querySelectorAll(".pass-eye-btn").forEach(b => { b.innerHTML = ICON_EYE_SVG; });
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
  if (menuKey === "Scan") {
    return `<svg class="ui-icon ui-icon-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/></svg>`;
  }
  if (menuKey === "Rekap") {
    return `<svg class="ui-icon ui-icon-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>`;
  }
  if (menuKey === "Jadwal") {
    return `<svg class="ui-icon ui-icon-lg" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  }
  return `<svg class="ui-icon ui-icon-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`;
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

const AVATAR_PRIA_SRC = "./avatar-pria.png";
const AVATAR_WANITA_SRC = "./avatar-wanita.png";
const ANIMASI_PULANG_SRC = "./animasi-pulang.gif";

function renderAnimasiAvatarSukses(isPulang = false) {
  if (isPulang) {
    return `<img src="${ANIMASI_PULANG_SRC}" alt="Animasi Absen Pulang" class="sukses-avatar-img" style="animation:none" />`;
  }
  const isWanita = genderStafAktif === "P";
  const src = isWanita ? AVATAR_WANITA_SRC : AVATAR_PRIA_SRC;
  const alt = isWanita ? "Avatar Sukses Perempuan" : "Avatar Sukses Laki-laki";
  return `<img src="${src}" alt="${alt}" class="sukses-avatar-img" />`;
}

function tampilkanNotifSukses(jenis, pesanServer) {
  lastAnnouncementJenis = jenis === "pulang" ? "pulang" : "masuk";
  const isPulang = lastAnnouncementJenis === "pulang", stage = $("suksesAnimStage");
  if (stage) {
    stage.className = `anim-stage ${isPulang ? "pulang-stage" : "masuk-stage"}`;
    stage.innerHTML = renderAnimasiAvatarSukses(isPulang);
  }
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
const punyaAksesCabang = bCode => {
  const code = normCode(bCode);
  if (isAdmin) {
    if (punyaAksesPenuhAdmin()) return true;
    if (isAdminJadwalSkj()) return code === "SKJ";
    if (isAdminBogor()) return code === "MMBC-BGR";
    return false;
  }
  return Boolean(getAuthCabangObj(code));
};
function isAdminBogor() {
  return getRoleAdmin() === "admin" && getBranchAdmin() === "MMBC-BGR";
}
async function kunciCabangAktif() {
  if (!cabang) return; await hentikanKameraSelfie();
  try { sessionStorage.removeItem(`cab_auth_${cabang}`); localStorage.removeItem(`cab_auth_${cabang}`); localStorage.removeItem(`abs_cache_${cabang}`); } catch {}
  perbaruiBadgeCabang(); keBeranda();
}
function perbaruiBadgeCabang() {
  ["MMBC-BGR","SKJ","MMBC-PDG"].forEach(code => {
    const el = $(`statusCache-${code}`); if (!el) return;
    const ok = punyaAksesCabang(code);
    el.textContent = ok ? "Login Aktif" : "Perlu Login";
    el.className = "badge-lock" + (ok ? " badge-open" : "");
  });
}
function klikCabang(code, label) {
  const norm = normCode(code);
  if (isAdmin && !punyaAksesPenuhAdmin()) {
    if (isAdminJadwalSkj() && norm !== "SKJ") {
      kirimSystemAlert({
        event_type: "illegal_access",
        severity: "urgent",
        branch_code: norm,
        staff_name: adminSession?.username || "adminskj",
        title: "Akses Ilegal Cabang",
        message: `Akun ${adminSession?.username || "adminskj"} mencoba mengakses cabang ${CAPSUP_CABANG[norm] || label || norm} tanpa izin.`
      });
      return tampilkanInfo("Akun adminskj hanya memiliki akses ke cabang Kedai SKJ.");
    }
    if (isAdminBogor() && norm !== "MMBC-BGR") {
      kirimSystemAlert({
        event_type: "illegal_access",
        severity: "urgent",
        branch_code: norm,
        staff_name: adminSession?.username || "adminbogor",
        title: "Akses Ilegal Cabang",
        message: `Akun ${adminSession?.username || "adminbogor"} mencoba mengakses cabang ${CAPSUP_CABANG[norm] || label || norm} tanpa izin.`
      });
      return tampilkanInfo("Akun adminbogor hanya memiliki akses ke cabang MMBC Bogor.");
    }
  }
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
  const namaCabang = CAPSUP_CABANG[normCode(code)] || label || code;
  e.style.display = "none";
  if (!u || !p) { e.style.display = "block"; e.textContent = "Username dan password wajib diisi."; return; }
  const data = await panggilRpcPublik("verifikasi_login_app", { p_username: u, p_password: p, p_scope: "branch", p_branch_code: code });
  if (data?.ok) {
    localStorage.setItem(`cab_auth_${code}`, JSON.stringify({
      ok: true,
      branchCode: data.branch_code || code,
      user: data.username || u,
      role: data.role || "staff",
      loginAt: Date.now()
    }));
    perbaruiBadgeCabang(); tutupLoginCabang(); bukaHalamanCabang(code, label);
  } else {
    const pesanErr = data?.pesan || `Username/password ${namaCabang} salah.`;
    e.style.display = "block";
    e.textContent = pesanErr;

    kirimSystemAlert({
      event_type: "branch_login_fail",
      severity: "warning",
      branch_code: code,
      staff_name: u || "-",
      client_ip: ipPublik || null,
      title: `Gagal Login Cabang: ${namaCabang}`,
      message: `Percobaan login gagal di cabang ${namaCabang} dengan username "${u}". Alasan: ${pesanErr}`
    });
  }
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
  if ($("cutiLeftRow")) $("cutiLeftRow").style.display = id === "scrCabang" ? "flex" : "none";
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
async function fetchDenganTimeout(url, ms = 3500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

async function ambilIp() {
  const sumberIp = [
    async () => (await (await fetchDenganTimeout("https://api.ipify.org?format=json")).json())?.ip,
    async () => (await (await fetchDenganTimeout("https://api64.ipify.org?format=json")).json())?.ip,
    async () => (await (await fetchDenganTimeout("https://ipv4.icanhazip.com/")).text())?.trim()
  ];

  ipPublik = "";
  for (const ambil of sumberIp) {
    try {
      const hasil = String((await ambil()) || "").trim();
      if (hasil && /^[0-9a-f.:]+$/i.test(hasil)) {
        ipPublik = hasil;
        break;
      }
    } catch {}
  }

  tampilkanIpKeUi();
  return ipPublik;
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
    if (lblIpSub) lblIpSub.textContent = ipPublik ? `IP seluler terdeteksi: ${ipPublik} (diizinkan via Bypass)` : "Akses via akun Bypass";
    return;
  }

  if (!mapCabang[code]) {
    try { await muatCabang(); } catch {}
  }
  const curBranch = mapCabang[code];
  const isKunciIp = curBranch ? (curBranch.allow_public_ip === false) : true;

  if (!isKunciIp) {
    banner.style.display = "none";
    banner.classList.remove("cellular-alert");
    return;
  }

  banner.style.display = "block";
  if (lblNet) lblNet.textContent = "Mengecek Wi-Fi...";
  if (!ipPublik) await ambilIp();

  let aktifSemua = [];
  try {
    const r = await api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&is_active=eq.true");
    if (r.ok) {
      const rows = await r.json();
      if (Array.isArray(rows) && rows.length) {
        daftarWifi = rows;
        aktifSemua = rows.filter(w => w.is_active !== false);
      }
    }
  } catch {}
  if (!aktifSemua.length) {
    aktifSemua = daftarWifi.filter(w => w.is_active !== false);
  }

  const bId = curBranch?.id;
  const aktifCabang = aktifSemua.filter(w => !bId || String(w.branch_id) === String(bId));
  const poolWifi = aktifCabang.length ? aktifCabang : aktifSemua;
  const matchedWifi = ipPublik
    ? poolWifi.find(w => String(w.public_ip || "").trim() === ipPublik)
    : null;

  if (matchedWifi) {
    banner.classList.remove("cellular-alert");
    if (lblNet) lblNet.textContent = matchedWifi.wifi_name || "Wi-Fi Kantor";
    if (lblHint) lblHint.textContent = "Terhubung ke Wi-Fi kantor";
    if (lblIpSub) lblIpSub.textContent = `IP terdeteksi: ${ipPublik}`;
  } else {
    banner.classList.add("cellular-alert");
    if (lblNet) lblNet.textContent = "Belum terhubung ke Wi-Fi kantor";
    if (lblHint) lblHint.textContent = "Ganti ke Wi-Fi kantor di HP Anda, lalu klik Refresh.";
    if (lblIpSub) lblIpSub.textContent = ipPublik ? `IP terdeteksi: ${ipPublik} ` : "IP tidak terdeteksi — ganti ke Wi-Fi kantor lalu klik Refresh Wi-Fi.";

    try {
      const jamMenitWib = new Date().toLocaleTimeString("en-GB", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }); 
      const [hh, mm] = jamMenitWib.split(":").map(Number);
      const totalMenit = hh * 60 + mm;

      // Jendela 05:30 - 09:10 (330 - 550) dan 17:30 - 18:40 (1050 - 1120)
      const isJamCek =
        (totalMenit >= 5 * 60 + 30 && totalMenit <= 9 * 60 + 10) ||
        (totalMenit >= 17 * 60 + 30 && totalMenit <= 18 * 60 + 40);

      if (isJamCek) {
        const slot = hh < 12 ? "pagi_0530_0910" : "sore_1730_1840";
        const cdKey = `ntfy_ip_slot_${code}_${tglWib()}_${slot}_${ipPublik || "none"}`;
        if (!sessionStorage.getItem(cdKey)) {
          sessionStorage.setItem(cdKey, "1");
          const namaCabang = CAPSUP_CABANG[normCode(code)] || code;
          kirimSystemAlert({
            event_type: "ip_mismatch",
            severity: "warning",
            branch_code: code,
            client_ip: ipPublik || "Tidak terdeteksi",
            title: `IP Tidak Sesuai (${namaCabang})`,
            message: `Cek ${jamMenitWib} WIB: IP Wi-Fi berubah / tidak sesuai di ${namaCabang}. IP terdeteksi: ${ipPublik || "Tidak terdeteksi"}. Silakan cek & update IP di dashboard admin.`
          });
        }
      }
    } catch {}
  }
}

async function refreshJaringanCabang() {
  if ($("lblJaringanCabang")) $("lblJaringanCabang").textContent = "Mengecek Wi-Fi...";
  ipPublik = "";
  await ambilIp();
  if (cabang) await muatInfoWifiCabang(cabang);

  if ($("p-Jadwal")?.classList.contains("active")) {
    await muatGridStaf();
  } else if ($("p-Rekap")?.classList.contains("active")) {
    await muatRekapStaf();
  }
}
async function muatCabang() {
  try {
    const r = await api("branches?select=id,code,name,allow_public_ip&order=code.asc");
    const rows = r.ok ? await r.json() : [];
    if (!Array.isArray(rows)) return;
    mapCabang = {}; rows.forEach(b => mapCabang[b.code] = b);
    if ($("tbCabang")) {
      $("tbCabang").innerHTML = rows.map((b, idx) => `<tr>
        <td class="sticky-no">${idx + 1}</td><td>${renderBranchLogoBadge(b.code)}</td>
        <td><span class="pill ${b.allow_public_ip?"p-on":"p-ket"}">${b.allow_public_ip?"Mode Publik":"Kunci IP Kantor"}</span></td>
        <td><button type="button" class="btn btn-xs btn-capsule-grad" data-toggle-publik="${escAttr(b.code)}" data-next="${!b.allow_public_ip}">${b.allow_public_ip?"Matikan":"Aktifkan"}</button></td>
      </tr>`).join("");
    }
  } catch {}
}
const kodeCabangDariId = branchId => Object.values(mapCabang).find(b => String(b.id) === String(branchId))?.code || "";

function sinkronkanInfoPeraturanCuti(code) {
  const up = String(code || "").toUpperCase();
  if ($("judulPeraturanCuti")) $("judulPeraturanCuti").textContent = `Peraturan Cuti · ${CAPSUP_CABANG[up] || up || "Cabang"}`;
  const ul = document.querySelector("#p-Cuti .cuti-list");
  const note = $("catatanPeraturanCuti");

  if (up === "SKJ") {
    if (ul) {
      ul.innerHTML = `
        <li class="cuti-item"><strong>-</strong> Rabu, sabtu dan minggu tidak boleh Libur ( cuti )</li>
        <li class="cuti-item"><strong>-</strong> Cuti 2 kali dalam satu bulan</li>
        <li class="cuti-item"><strong>-</strong> Jika ada rencana cuti, beritahu kak Yernita satu hari sebelum hari H, agar bisa di sesuaikan jumlah team yg bekerja</li>
        <li class="cuti-item"><strong>-</strong> Kalender Malaysia: <a href="https://www.timeanddate.com/calendar/?country=69" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;font-weight:700;text-decoration:underline">https://www.timeanddate.com/calendar/?country=69</a></li>
      `;
    }
    if (note) note.textContent = "Berlaku untuk seluruh staf cabang SKJ-Malaysia.";
    return;
  }

  if (ul) {
    ul.innerHTML = `
      <li class="cuti-item"><strong>a.</strong> Konfirmasi Cuti H-1 sebelum hari pelaksanaan.</li>
      <li class="cuti-item"><strong>b.</strong> Cuti urgent/mendesak dapat dikondisikan dengan manajemen.</li>
      <li class="cuti-item"><strong>c.</strong> Cuti Libur tanpa komfirmasi, Tidak memotong Cuti (Potong gaji), Batas konfirmasi sebelum jam masuk kerja 06:30 WIB.</li>
      <li class="cuti-item"><strong>d.</strong> Jumlah potong Gaji adalah Floret Perhari, Tidak ada kali 2 atau 3 lagi (Jumlah gaji pokok di bagi Gaji Harian).</li>
      <li class="cuti-item"><strong>e.</strong> Jika Cuti minus di akhir bulan, akan dikenakan pemotongan gaji.</li>
      <li class="cuti-item"><strong>f.</strong> Cuti tidak dapat diberikan ke staf lain tidak dapat diperjual belikan.</li>
      <li class="cuti-item"><strong>g.</strong> Satu hari maksimal jumlah cuti/libur hanya bisa 5 staff dalam satu kantor (berlaku Senin s/d Jumat).</li>
      <li class="cuti-item"><strong>h.</strong> Tidak boleh cuti bersamaan dalam divisi/tim yang sama.</li>
      <li class="cuti-item"><strong>i.</strong> Telat lebih dari 5 kali tidak mendapatkan bonus tahunan.</li>
      <li class="cuti-item"><strong>j.</strong> Menabung libur maksimal 1 hari dalam satu bulan (kondisi normal).</li>
      <li class="cuti-item"><strong>k.</strong> Waktu cuti berlaku dan harus dihabiskan sampai 30 September di tahun berjalan.</li>
      <li class="cuti-item"><strong>l.</strong> Jika tidak konsisten, manajemen berhak meninjau ulang kebijakan cuti berikutnya.</li>
    `;
  }
  if (note) note.textContent = `Ketentuan Peraturan Cuti berlaku untuk ${CAPSUP_CABANG[up] || up} (konsisten dengan aturan cuti MMBC Bogor & MMBC Padang).`;
}
function sinkronkanTombolBawahCabang(inDetailStage = false) {
  if ($("btnCabangBerandaBawah")) $("btnCabangBerandaBawah").style.display = inDetailStage ? "none" : "inline-flex";
  if ($("btnStafBackBawah")) $("btnStafBackBawah").style.display = inDetailStage ? "inline-flex" : "none";
}

async function kembaliKeMenuCabang() {
  await tutupKamera(); await hentikanKameraSelfie();
  ["Scan","Rekap","Jadwal","Cuti"].forEach(k => { $("st-"+k)?.classList.remove("active"); $("p-"+k)?.classList.remove("active"); });
  if ($("stafDetailStage")) $("stafDetailStage").style.display = "none";
  if ($("stafMenuSelector")) {
    $("stafMenuSelector").classList.remove("hidden");
    $("stafMenuSelector").style.display = "";
  }
  if ($("btnCabangBeranda")) $("btnCabangBeranda").style.display = "inline-flex";
  if ($("btnStafBack")) $("btnStafBack").style.display = "none";
  sinkronkanTombolBawahCabang(false);
  syncMenuCabangIcons();
}

async function bukaHalamanCabang(code, label) {
  if (!punyaAksesCabang(code)) return klikCabang(code, label);
  await tutupKamera(); await hentikanKameraSelfie();
  cabang=code; labelCabang=CAPSUP_CABANG[code]||label; qrKode=""; namaStafAktif=""; blobFoto=null; fotoSudahDiambil=false;
  setTema(code); showScr("scrStaf"); sinkronkanInfoPeraturanCuti(code);
  if ($("stafHeaderLogoWrap")) $("stafHeaderLogoWrap").innerHTML = renderLogoMark(code, "lg");
  syncMenuCabangIcons(); $("judulCabang").textContent = `Absensi ${labelCabang}`;
  $("namaStafSaja").textContent="-"; siapkanOpsiLokasiCabang(code);
  $("canvasPreview").style.display="none"; $("btnUlangFoto").style.display="none";
  if ($("cariJadwalStafInput")) $("cariJadwalStafInput").value = "";
  if ($("cariLogStafInput")) $("cariLogStafInput").value = "";
  isiSelectBulan("blnStafSelect", BULAN_MULAI_DROPDOWN);
  await kembaliKeMenuCabang();
  await muatInfoWifiCabang(code);
}

async function tabStaf(t) {
  if (!cabang) return;
  syncMenuCabangIcons();
  if ($("stafMenuSelector")) {
    $("stafMenuSelector").classList.add("hidden");
    $("stafMenuSelector").style.display = "none";
  }
  if ($("stafDetailStage")) $("stafDetailStage").style.display = "block";
  if ($("btnCabangBeranda")) $("btnCabangBeranda").style.display = "none";
  if ($("btnStafBack")) $("btnStafBack").style.display = "inline-flex";
  sinkronkanTombolBawahCabang(true);
  ["Scan","Rekap","Jadwal","Cuti"].forEach(k => { $("st-"+k).classList.toggle("active", k===t); $("p-"+k).classList.toggle("active", k===t); });
  if (t === "Scan") {
    qrKode=""; namaStafAktif=""; blobFoto=null; fotoSudahDiambil=false;
    $("namaStafSaja").textContent="-"; $("canvasPreview").style.display="none"; $("btnUlangFoto").style.display="none";
    setTahapScanner("scan"); await hentikanKameraSelfie(); await bukaKamera();
  } else { await tutupKamera(); await hentikanKameraSelfie(); }
  if (t === "Rekap") await muatRekapStaf();
  if (t === "Jadwal") await muatGridStaf();
  if (t === "Cuti") sinkronkanInfoPeraturanCuti(cabang);
}

async function bukaKamera() {
  if (scanning || !window.Html5Qrcode) return;
  await hentikanKameraSelfie(); scanner ||= new Html5Qrcode("qrReader"); scanning = true;
  $("btnBukaKamera").disabled = true; $("btnTutupKamera").disabled = false;
  try {
    await scanner.start({ facingMode:"environment" }, { fps:10, qrbox:210 }, async txt => {
      const k = normCode(txt); if (!k || k.length < 3) return;
      await tutupKamera(); await verifikasiQrCabang(k);
    }, () => {});
  } catch (err) {
    scanning = false; $("btnBukaKamera").disabled = false; $("btnTutupKamera").disabled = true;
    alert(`Kamera scan gagal dibuka: ${err?.message||"izin kamera ditolak"}.`);
  }
}
async function tutupKamera() {
  if (scanner && scanning) { try { await scanner.stop(); } catch {} }
  scanning = false; $("btnBukaKamera").disabled = false; $("btnTutupKamera").disabled = true;
}
async function mulaiKameraSelfie() {
  await hentikanKameraSelfie(); fotoSudahDiambil=false; blobFoto=null;
  $("canvasPreview").style.display="none"; $("btnUlangFoto").style.display="none"; $("btnAmbilSelfie").style.display="inline-flex";
  const vid = $("selfieVideo"); vid.style.display="block";
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Browser tidak mendukung kamera live.");
    selfieStream = await navigator.mediaDevices.getUserMedia({ video:{facingMode:"user",width:{ideal:720},height:{ideal:960}}, audio:false });
    vid.srcObject = selfieStream; await vid.play();
  } catch (err) { alert(`Gagal membuka kamera selfie: ${err?.message||"izinkan akses kamera"}.`); }
}
async function hentikanKameraSelfie() {
  if (selfieStream) { selfieStream.getTracks().forEach(tr => tr.stop()); selfieStream = null; }
  const vid = $("selfieVideo"); if (vid) { vid.pause(); vid.srcObject = null; }
}
function gambarWatermarkKeCanvas(sumberEl, isMirrored = true) {
  const vw = sumberEl.videoWidth || sumberEl.naturalWidth || 640, vh = sumberEl.videoHeight || sumberEl.naturalHeight || 480;
  const c = $("canvasPreview"), w = Math.min(720, vw), h = Math.round(vh * (w / vw));
  c.width = w; c.height = h; const ctx = c.getContext("2d");
  ctx.save(); if (isMirrored) { ctx.translate(w, 0); ctx.scale(-1, 1); } ctx.drawImage(sumberEl, 0, 0, w, h); ctx.restore();
  ctx.fillStyle = "rgba(15,23,42,.85)"; ctx.fillRect(0, h - 54, w, 54);
  ctx.fillStyle = "#fff"; ctx.font = "bold 13px Arial";
  ctx.fillText(`${CAPSUP_CABANG[cabang]||labelCabang} | ${namaStafAktif||"-"} | ${getLokasiAktif()}`, 12, h - 31);
  ctx.fillStyle = "#38bdf8"; ctx.fillText(waktuWibSingkat()+" WIB", 12, h - 12);
  return c;
}
function updateLiveOverlay() {
  if (fotoSudahDiambil && $("canvasPreview").style.display !== "none") {
    gambarWatermarkKeCanvas($("canvasPreview"), false).toBlob(b => { if (b) blobFoto = b; }, "image/jpeg", 0.8);
  }
}
async function ambilFotoLive() {
  const vid = $("selfieVideo");
  if (!selfieStream || !vid.videoWidth) return alert("Kamera belum siap.");
  const c = gambarWatermarkKeCanvas(vid, true); c.style.display="block"; vid.style.display="none";
  fotoSudahDiambil=true; blobFoto=await new Promise(r => c.toBlob(r,"image/jpeg",0.8));
  $("btnAmbilSelfie").style.display="none"; $("btnUlangFoto").style.display="inline-flex";
}
const ulangFotoLive = async () => { fotoSudahDiambil=false; blobFoto=null; await mulaiKameraSelfie(); };
async function verifikasiQrCabang(code) {
  const cleanCode = normCode(code);
  if (!cleanCode || !qrMilikCabang(cleanCode, cabang)) { alert(`QR bukan milik ${labelCabang}.`); await bukaKamera(); return; }
  const bypassAktif = isUserBypassAktif(cabang);
  if (!bypassAktif && !ipPublik) await ambilIp();
  const ipKirim = bypassAktif ? "BYPASS_CELLULAR" : ipPublik;
  const d = await panggilRpcPublik("cek_status_absensi", { p_branch_code: cabang, p_staff_code: cleanCode, p_client_ip: ipKirim });
  if (!d?.status) { alert(d?.pesan || "QR tidak valid atau jaringan belum sesuai."); await bukaKamera(); return; }
  qrKode = cleanCode; namaStafAktif = String(d.nama || "Staf").slice(0, 80);
  genderStafAktif = String(d.gender || "").toUpperCase();
  siapkanOpsiLokasiCabang(cabang); $("namaStafSaja").textContent = namaStafAktif; setTahapScanner("selfie");
  if (d.tipe === "pulang") { $("selfieBox").style.display = "none"; await prosesAbsenPulangLangsung(); }
  else { $("selfieBox").style.display = "block"; await mulaiKameraSelfie(); }
}
let isProcessingPulang = false;

async function prosesAbsenPulangLangsung() {
  if (isProcessingPulang || !qrKode || !qrMilikCabang(qrKode, cabang)) return;
  isProcessingPulang = true;
  try {
    const bypassAktif = isUserBypassAktif(cabang);
    if (!bypassAktif && !ipPublik) await ambilIp();
    const ipKirim = bypassAktif ? "BYPASS_CELLULAR" : ipPublik;
    const pj = await panggilRpcPublik("proses_absen_pulang", { p_branch_code: cabang, p_staff_code: qrKode, p_client_ip: ipKirim });
    if (pj?.status) {
      await muatRekapStaf();
      tampilkanNotifSukses("pulang", pj?.pesan);
    } else {
      const pesanErr = pj?.pesan || "Gagal memproses absen pulang.";
      tampilkanInfo(pesanErr);
      kirimSystemAlert({
        event_type: "absen_pulang_fail",
        severity: "warning",
        branch_code: cabang,
        staff_name: `${namaStafAktif || "-"} (${qrKode})`,
        client_ip: ipPublik || ipKirim,
        title: `Gagal Absen Pulang - ${namaStafAktif || qrKode}`,
        message: `Staf: ${namaStafAktif || "-"} (${qrKode})\nAlasan: ${pesanErr}`
      });
    }
  } finally {
    isProcessingPulang = false;
  }
}
async function kirimMasuk() {
  if (!qrKode || !qrMilikCabang(qrKode, cabang)) return alert("Scan QR staf cabang yang sesuai dulu.");
  if (!fotoSudahDiambil || !blobFoto) return alert("Ambil foto selfie live terlebih dahulu.");
  if (blobFoto.size > MAX_SELFIE_BYTES) return alert("Ukuran foto selfie terlalu besar. Silakan foto ulang.");
  const bypassAktif = isUserBypassAktif(cabang);
  if (!bypassAktif && !ipPublik) await ambilIp();
  const ipKirim = bypassAktif ? "BYPASS_CELLULAR" : ipPublik;
  const btn = $("btnAbsenSelesai"); btn.disabled = true; btn.textContent = "Mengirim...";
  try {
    const folderCabang = cabang || (qrKode.startsWith("PDG") ? "MMBC-PDG" : qrKode.startsWith("SKJ") ? "SKJ" : "MMBC-BGR");
    const path = `${folderCabang}/${tglWib()}/${qrKode}.jpg`;
    const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, { method: "POST", headers: { ...hGet, "Content-Type": "image/jpeg", "x-upsert": "true" }, body: blobFoto });
    if (!up.ok) {
      kirimSystemAlert({
        event_type: "absen_masuk_fail",
        severity: "warning",
        branch_code: cabang,
        staff_name: `${namaStafAktif || "-"} (${qrKode})`,
        client_ip: ipPublik || ipKirim,
        title: `Gagal Absen Masuk - ${namaStafAktif || qrKode}`,
        message: `Staf: ${namaStafAktif || "-"} (${qrKode})\nAlasan: Gagal upload foto selfie (HTTP ${up.status}).`
      });
      return alert("Gagal upload foto selfie.");
    }
    const url = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
    const j = await panggilRpcPublik("proses_absen_masuk", { p_branch_code: cabang, p_staff_code: qrKode, p_location_note: getLokasiAktif(), p_selfie_url: url, p_client_ip: ipKirim });
    if (j?.status) {
      await hentikanKameraSelfie(); blobFoto = null; fotoSudahDiambil = false; $("canvasPreview").style.display = "none";
      await muatRekapStaf(); tampilkanNotifSukses("masuk", j?.pesan);
    } else {
      const pesanErr = j?.pesan || "Absen masuk gagal diproses.";
      tampilkanInfo(pesanErr);
      kirimSystemAlert({
        event_type: "absen_masuk_fail",
        severity: "warning",
        branch_code: cabang,
        staff_name: `${namaStafAktif || "-"} (${qrKode})`,
        client_ip: ipPublik || ipKirim,
        title: `Gagal Absen Masuk - ${namaStafAktif || qrKode}`,
        message: `Staf: ${namaStafAktif || "-"} (${qrKode})\nAlasan: ${pesanErr}`
      });
    }
  } catch (err) {
    const pesanErr = err?.message || "Kesalahan jaringan saat kirim absen masuk.";
    kirimSystemAlert({
      event_type: "absen_masuk_fail",
      severity: "warning",
      branch_code: cabang,
      staff_name: `${namaStafAktif || "-"} (${qrKode})`,
      client_ip: ipPublik || ipKirim,
      title: `Gagal Absen Masuk - ${namaStafAktif || qrKode}`,
      message: `Staf: ${namaStafAktif || "-"} (${qrKode})\nAlasan: ${pesanErr}`
    });
    alert(`Kesalahan jaringan: ${err?.message || "coba lagi"}.`);
  }
  finally { btn.disabled = false; btn.textContent = "Kirim Absen"; }
}

function filterLogHarianStaf() {
  const tgl = tglWib();
  const ymNow = tgl.slice(0, 7);
  const q = ($("cariLogStafInput")?.value || "").trim().toLowerCase();
  let rowsTampil = [];
  if (q) {
    rowsTampil = stafRekapCache.filter(x => {
      const nm = String(x.nama_staf || x.full_name || "").toLowerCase();
      const tg = String(x.tanggal || x.attendance_date || "").slice(0, 10);
      return nm.includes(q) && tg.startsWith(ymNow);
    });
    if ($("infoFilterLogStaf")) $("infoFilterLogStaf").textContent = `Menampilkan ${rowsTampil.length} log (1 bulan penuh)`;
  } else {
    const rowsHariIni = stafRekapCache.filter(x => String(x.tanggal || x.attendance_date || "").slice(0, 10) === tgl);
    rowsTampil = rowsHariIni;
    if ($("infoFilterLogStaf")) $("infoFilterLogStaf").textContent = `Hari ini (${tgl}) · ${rowsHariIni.length} log`;
  }
  $("tbRekapStaf").innerHTML = rowsTampil.map((x, idx) => `<tr>
    <td class="sticky-no">${idx + 1}</td>
    <td><span class="pill p-ket">${escAttr(toYmd(x.tanggal || x.attendance_date) || tgl)}</span></td>
    <td class="sticky-n"><span class="pill p-ket sticky-n-text">${escAttr(x.nama_staf || x.full_name || "-")}</span></td>
    <td>${escAttr(fmtJamMenit(x.jam_masuk))}</td><td>${escAttr(fmtJamMenit(x.jam_pulang))}</td>
    <td><span class="pill">${(() => { const st = bersihEmojiStatus(x.status_shift || x.status || "-"); return escAttr(/terlambat|telat|tlt/i.test(st) ? st + " ❌" : st); })()}</span></td>
    <td><span class="pill p-ket">${escAttr(x.lokasi || x.location_note || "-")}</span></td>
    <td><span class="pill p-priv">Privat</span></td>
  </tr>`).join("") || `<tr><td colspan="8"><span class="pill">${q ? `Tidak ada log 1 bulan ini untuk "${escAttr(q)}"` : `Belum ada data log harian untuk ${escAttr(labelCabang || cabang)}`}</span></td></tr>`;
}

async function muatRekapStaf() {
  $("thLogStaf").innerHTML = `<th class="sticky-no">No</th><th>Tanggal</th><th class="sticky-n">Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Lokasi</th><th>Foto Selfie</th>`;
  $("tbRekapStaf").innerHTML = `<tr><td colspan="8"><span class="pill">Memuat log harian...</span></td></tr>`;
  try {
    const tgl = tglWib();
    if (!mapCabang[cabang]?.id) await muatCabang();
    const bId = mapCabang[cabang]?.id || "";
    const ymNow = tgl.slice(0, 7);
    const rkRes = await api(`rpc/get_log_harian_publik`, {
      method: "POST",
      body: JSON.stringify({ p_branch_code: cabang, p_ym: ymNow })
    });
    const stRes = await api(`staff?select=id,staff_code,full_name,branch_id${bId ? `&branch_id=eq.${bId}` : ""}`);
    if (!rkRes.ok) {
      const errJson = await rkRes.json().catch(() => ({}));
      $("tbRekapStaf").innerHTML = `<tr><td colspan="8"><span class="pill">Gagal baca v_rekap_absensi (${escAttr(errJson.code || rkRes.status)}): ${escAttr(errJson.message || "Cek query/RLS")}</span></td></tr>`;
      return;
    }
    const allRows = await rkRes.json(), branchStaff = stRes.ok ? await stRes.json() : [];
    const validCodes = new Set((Array.isArray(branchStaff) ? branchStaff : []).map(s => normCode(s.staff_code)).filter(Boolean));
    const validNames = new Set((Array.isArray(branchStaff) ? branchStaff : []).map(s => normNamaStaf(s.full_name)).filter(Boolean));
    const hasStaffFilter = validCodes.size > 0 || validNames.size > 0;
    stafRekapCache = (Array.isArray(allRows) ? allRows : []).filter(x => {
      const kd = normCode(x.id_staf || x.staff_code || x.code), nm = normNamaStaf(x.nama_staf || x.full_name);
      if (hasStaffFilter) {
        const matchCode = kd ? validCodes.has(kd) : false, matchName = nm ? validNames.has(nm) : false;
        if (!matchCode && !matchName) return false;
        if (kd && !matchCode && !cocokCabang(x, cabang)) return false;
      } else if (!cocokCabang(x, cabang)) return false;
      const tg = toYmd(x.tanggal || x.attendance_date) || tgl;
      return !(kd && tg && isRowDihapusLokal(kd, tg));
    });
    filterLogHarianStaf();
  } catch (err) {
    console.error("Error muatRekapStaf:", err);
    $("tbRekapStaf").innerHTML = `<tr><td colspan="8"><span class="pill">Gagal memuat log harian.</span></td></tr>`;
  }
}

async function ambilGrid(bCode, ym) {
  if (!mapCabang[bCode]?.id) await muatCabang();
  if (String(bCode || "").toUpperCase() === "MMBC-PDG") {
    panggilRpcPublik("auto_cuti_padang_h_plus_1", {}).catch(() => {});
  }
  const [y, m] = (ym || BULAN_MULAI_DROPDOWN).split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const d1 = `${y}-${String(m).padStart(2, "0")}-01`;
  const d2 = `${y}-${String(m).padStart(2, "0")}-${String(days).padStart(2, "0")}`;
  const bId = mapCabang[bCode]?.id || "";
  const periodeOkt = getPeriodeOktober(ym);

  // Patokan saldo awal di tabel staff adalah posisi s.d. 20 Des 2026.
  // Semua perubahan Cuti, T, dan TLT dihitung kumulatif mulai 2026-12-21 s.d. akhir bulan yg dipilih (d2).
  const cutiStart = "2026-12-21";

  try {
    const stPromise = api(`staff?select=id,staff_code,full_name,leave_balance,late_balance,leave_period_start,sort_order,is_group_end,default_shift&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=sort_order.asc,staff_code.asc`, { cache: "no-store" });
    const rkPromise = api(`v_rekap_absensi?select=id_staf,tanggal,status_shift,jam_masuk&tanggal=gte.${d1}&tanggal=lte.${d2}`, { cache: "no-store" });
    const lgPromise = api(`attendance_logs?select=staff_id,attendance_date,is_late,status_mode,result_label&attendance_date=gte.${d1}&attendance_date=lte.${d2}`, { cache: "no-store" });

    const [stRes, rkRes, lgRes] = await Promise.all([stPromise, rkPromise, lgPromise]);
    const stRaw = stRes.ok ? await stRes.json() : [];
    const rk = rkRes.ok ? await rkRes.json() : [];
    const lg = lgRes.ok ? await lgRes.json() : [];
    const st = urutkanStafCabang(stRaw, bCode);

    const staffIds = (st || []).map(s => s.id).filter(Boolean).join(",");
    const idFilter = staffIds ? `&staff_id=in.(${staffIds})` : "";

    const [scRes, scPeriodeRes] = await Promise.all([
      api(`schedules?select=staff_id,work_date,shift_code&work_date=gte.${d1}&work_date=lte.${d2}${idFilter}&limit=5000`, { cache: "no-store" }),
      api(`schedules?select=staff_id,work_date,shift_code&work_date=gte.${cutiStart}&work_date=lte.${d2}${idFilter}&limit=10000`, { cache: "no-store" })
    ]);
    const sc = scRes.ok ? await scRes.json() : [];
    const scPeriode = scPeriodeRes.ok ? await scPeriodeRes.json() : [];

    const map = {};
    const cutiTerpakaiPeriode = {};
    const tabungLiburPeriode = {};
    const telatKuasPeriode = {};
    const staffIdToCode = {};
    const codeToStaffId = {};
    const dbLogMap = {};

    (st || []).forEach(s => {
      const sid = normStaffId(s.id);
      const kd = normCode(s.staff_code);
      staffIdToCode[sid] = kd;
      codeToStaffId[kd] = sid;
    });

    (lg || []).forEach(l => {
      const kd = staffIdToCode[normStaffId(l.staff_id)];
      if (kd) dbLogMap[`${kd}_${toYmd(l.attendance_date)}`] = l;
    });

    (sc || []).forEach(x => {
      const sid = normStaffId(x.staff_id);
      const tglKey = toYmd(x.work_date);
      const codeVal = String(x.shift_code || "").trim();
      if (!sid || !tglKey || (bCode === "MMBC-PDG" && codeVal.toUpperCase() === "S3")) return;
      (map[sid] ||= {})[tglKey] = codeVal || "-";
    });

    // Akumulasi kumulatif dari 2026-12-21 s.d. akhir bulan yang sedang dibuka
    (scPeriode || []).forEach(x => {
      const sid = normStaffId(x.staff_id);
      const up = String(x.shift_code || "").trim().toUpperCase();
      if (!sid) return;
      if (up === "CUTI") cutiTerpakaiPeriode[sid] = (cutiTerpakaiPeriode[sid] || 0) + 1;
      else if (up === "T") tabungLiburPeriode[sid] = (tabungLiburPeriode[sid] || 0) + 1;
      else if (up === "TLT") telatKuasPeriode[sid] = (telatKuasPeriode[sid] || 0) + 1;
      // A, CD, CN, CL diabaikan (netral)
    });

    const telat = {}, hadir = {}, hadirSet = new Set();
    (rk || []).forEach(x => {
      const kd = normCode(x.id_staf || x.staff_code);
      const tg = toYmd(x.tanggal);
      if (!kd || isRowDihapusLokal(kd, tg)) return;
      const kor = getKoreksiRow(kd, tg);
      const dbLog = dbLogMap[`${kd}_${tg}`];
      const rawStatus = dbLog?.result_label || x.status_shift;
      const statusMode = kor?.status_mode || dbLog?.status_mode || (dbLog && dbLog.is_late === false && /terlambat|telat/i.test(String(x.status_shift || "")) ? "tidak_terlambat" : "asli");
      const isLate = statusMode === "tidak_terlambat" ? false : (String(rawStatus || "").toLowerCase().includes("terlambat") || String(rawStatus || "").toUpperCase().includes("TLT"));
      if (isLate && tg >= cutiStart) telat[kd] = (telat[kd] || 0) + 1;
      if (x.jam_masuk) {
        hadir[kd] = (hadir[kd] || 0) + 1;
        const sidMatch = codeToStaffId[kd];
        if (sidMatch) hadirSet.add(`${sidMatch}|${tg}`);
      }
    });

    return {
      y, m, days,
      staff: st || [],
      map,
      cutiTerpakaiPeriode,
      tabungLiburPeriode,
      telatKuasPeriode,
      periodeStartYear: periodeOkt.startYear,
      telat,
      hadir,
      hadirSet
    };
  } catch {
    return {
      y, m, days,
      staff: [],
      map: {},
      cutiTerpakaiPeriode: {},
      tabungLiburPeriode: {},
      telatKuasPeriode: {},
      periodeStartYear: 2026,
      telat: {},
      hadir: {},
      hadirSet: new Set()
    };
  }
}

function renderGridHtml(data, editable, bCode, filterNama) {
  const { y, m, days, staff, map, cutiTerpakaiPeriode = {}, tabungLiburPeriode = {}, telatKuasPeriode = {}, hadirSet } = data;
  const cekHadir = hadirSet instanceof Set ? hadirSet : new Set();
  const q = String(filterNama || "").trim().toLowerCase();
  const list = q ? staff.filter(s => String(s.full_name || "").toLowerCase().includes(q)) : staff;
  const isSkj = isSkjCode(bCode);
  const hariIni = tglWib();
  const KODE_MASUK = ["S1", "S2", "S3", "M", "T", "TP", "TLT", "L"];

  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  let h = `<tr>
    <th class="sticky-no">No</th>
    <th class="sticky-n">Nama</th>
    ${isSkj ? "" : `<th class="col-compact">Sisa<br>Cuti</th><th class="col-compact">Jml<br>Telat</th><th>Uang Makan</th>`}`;

  for (let d = 1; d <= days; d++) {
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    const dn = dayNames[dow];
    const isWknd = dow === 0 || dow === 6;
    const isSeninSep = d > 1 && dow === 1;
    const tglHead = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = tglHead === hariIni;
    const thCls = ["col-day", isWknd ? "wknd" : "", isSeninSep ? "wk-sep" : "", isToday ? "th-today" : ""].filter(Boolean).join(" ");
    h += `<th class="${thCls}">${d}<br><span style="font-size:8.5px;font-weight:500">${dn}</span></th>`;
  }
  h += `</tr>`;

  const body = list.map((s, idx) => {
    const sid = normStaffId(s.id);
    const rowMap = map[sid] || {};

    let jmlMasuk = 0;
    let cells = "";

    for (let d = 1; d <= days; d++) {
      const dt = new Date(y, m - 1, d);
      const isSeninSep = d > 1 && dt.getDay() === 1;
      const tgl = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const isToday = tgl === hariIni;

      const code = rowMap[tgl] || "-";
      const up = String(code).trim().toUpperCase();
      const wajibMasuk = KODE_MASUK.includes(up);

      // Uang makan: A (Alfa), Off, Cuti, CD, CN, CL tidak dihitung
      if (!isSkj && wajibMasuk) {
        jmlMasuk += 1;
      }

      // Indikator peringatan (! merah): jadwal wajib masuk & tanggal <= hari ini tapi tidak ada scan QR
      const tidakAdaScan = !isSkj && cekHadir.size > 0 && wajibMasuk && tgl >= "2027-01-01" && tgl <= hariIni && !cekHadir.has(`${sid}|${tgl}`);
      const tdCls = ["col-day", isSeninSep ? "wk-sep" : "", isToday ? "td-today" : "", tidakAdaScan ? "cell-no-scan" : ""].filter(Boolean).join(" ");
      const titleWarn = tidakAdaScan ? ` title="Jadwal ${escAttr(code)} tapi belum ada scan QR absen masuk"` : "";

      const cls = getShiftPillClass(code);
      if (editable) {
        cells += `<td class="${tdCls}"${titleWarn} data-grid-cell="1" data-staff-id="${escAttr(s.id)}" data-work-date="${tgl}" data-code="${escAttr(code)}">
          <span class="pill ${cls}">${escAttr(code)}</span>
        </td>`;
      } else {
        cells += `<td class="${tdCls}"${titleWarn}><span class="pill ${cls}">${escAttr(code)}</span></td>`;
      }
    }

    // Saldo kumulatif otomatis meneruskan bulan-bulan sebelumnya (mulai 2026-12-21)
    const sisaCuti = Number(s.leave_balance ?? 0) - Number(cutiTerpakaiPeriode[sid] || 0) + Number(tabungLiburPeriode[sid] || 0);
    const totalTelat = Number(s.late_balance ?? 0) + Number(telatKuasPeriode[sid] || 0);
    const uangMakan = isSkj ? 0 : jmlMasuk * UANG_MAKAN_HARIAN;
    const isEndGrp = !q && isAkhirGrupJadwal(s, idx, list.length, bCode);

    return `<tr class="${isEndGrp ? "grp-sep" : ""}">
      <td class="sticky-no">${idx + 1}</td>
      <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(s.full_name || "-")}</span></td>
      ${isSkj ? "" : `
        <td class="col-compact"><span class="pill p-s">${sisaCuti}</span></td>
        <td class="col-compact"><span class="pill p-s">${totalTelat}</span></td>
        <td><span class="pill p-s">${escAttr(rp(uangMakan))}</span></td>
      `}
      ${cells}
    </tr>`;
  }).join("");

  return { h, body, count: list.length };
}

function filterBarisJadwalStaf() {
  if (!stafGridDataCache) return;
  const q = ($("cariJadwalStafInput")?.value || "").trim();
  const { h, body, count } = renderGridHtml(stafGridDataCache, false, cabang, q);
  $("thGridStaf").innerHTML = h;
  $("tbGridStaf").innerHTML = body || `<tr><td colspan="${stafGridDataCache.days + 2}"><span class="pill">Nama staf "${escAttr(q)}" tidak ditemukan.</span></td></tr>`;
  if ($("infoFilterJadwalStaf")) $("infoFilterJadwalStaf").textContent = q ? `Menampilkan ${count} staf (Nama & Jadwal)` : `${count} staf`;
}
async function muatGridStaf() {
  const ym = $("blnStafSelect")?.value || BULAN_MULAI_DROPDOWN;
  isiSelectBulan("blnStafSelect", ym); stafGridDataCache = await ambilGrid(cabang, ym); filterBarisJadwalStaf();
}

window.addEventListener("DOMContentLoaded", () => {
  const savedAdmin = typeof muatSesiAdminMemori === "function" ? muatSesiAdminMemori() : null;
  isAdmin = Boolean(savedAdmin?.username && savedAdmin?.password); adminSession = savedAdmin;
  siapkanSemuaDropdownBulan(BULAN_MULAI_DROPDOWN); updateCopyrightYear(); mountStaticBranchLogos();
  if (typeof terapkanHakAksesUiAdmin === "function") terapkanHakAksesUiAdmin();
  if (typeof renderAuditLogJadwal === "function") renderAuditLogJadwal();
  setTema(""); perbaruiBadgeCabang(); perbaruiLinkWa(); ambilIp(); muatCabang();
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    tutupFoto(); tutupLogin(); tutupLoginCabang(); tutupNotifSukses(); tutupModalInfo();
    if (typeof tutupModalLogEdit === "function") tutupModalLogEdit();
    if (typeof tutupEditAbsen === "function") tutupEditAbsen();
  }
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js")
    .then(() => console.log("Service Worker terdaftar"))
    .catch(err => console.error("Registrasi Service Worker gagal:", err)));
}

function bindAllEvents() {
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };

  // Topbar & Beranda
  on("navAdmin", "click", () => keAdmin());
  on("btnBack", "click", () => keBeranda());

  // Navigasi Staf & Cabang
  on("btnCabangBeranda", "click", () => keBeranda());
  on("btnCabangBerandaBawah", "click", () => keBeranda());
  on("btnStafBack", "click", () => kembaliKeMenuCabang());
  on("btnStafBackBawah", "click", () => kembaliKeMenuCabang());
  on("st-Scan", "click", () => tabStaf("Scan"));
  on("st-Rekap", "click", () => tabStaf("Rekap"));
  on("st-Jadwal", "click", () => tabStaf("Jadwal"));
  on("st-Cuti", "click", () => tabStaf("Cuti"));

  // Scanner & Selfie
  on("btnBukaKamera", "click", () => bukaKamera());
  on("btnTutupKamera", "click", () => tutupKamera());
  on("lokasiSelect", "change", () => updateLiveOverlay());
  on("btnAmbilSelfie", "click", () => ambilFotoLive());
  on("btnUlangFoto", "click", () => ulangFotoLive());
  on("btnAbsenSelesai", "click", () => kirimMasuk());

  // Filter Log & Jadwal Staf
  on("cariLogStafInput", "input", () => filterLogHarianStaf());
  on("blnStafSelect", "change", () => muatGridStaf());
  on("cariJadwalStafInput", "input", () => filterBarisJadwalStaf());

  // Menu Admin
  on("admCard-Jaringan", "click", () => bukaMenuAdmin("Jaringan"));
  on("admCard-Jadwal", "click", () => bukaMenuAdmin("Jadwal"));
  on("admCard-Rekap", "click", () => bukaMenuAdmin("Rekap"));
  on("admCard-Akses", "click", () => bukaMenuAdmin("Akses"));
  on("admCard-Qr", "click", () => bukaMenuAdmin("Qr"));
  on("admCard-Storage", "click", () => bukaMenuAdmin("Storage"));

  on("gridCabang", "change", () => onFilterGridAdminChange());
  on("blnAdminSelect", "change", () => onFilterGridAdminChange());
  on("fCabang", "change", () => muatRekapAdmin());
  on("fBulanSelect", "change", () => muatRekapAdmin());
  on("tarifPerJam", "input", () => muatRekapAdmin());
  on("cariRekapInput", "input", () => renderRekapBulanan());
  on("aksesCabangSelect", "change", () => isiFormKredensialCabang());
  on("qrCabang", "change", () => buatQrCabang());

  // Enter di kolom Password Login
  on("cabPass", "keydown", e => { if (e.key === "Enter") submitLoginCabang(); });
  on("inPass", "keydown", e => { if (e.key === "Enter") loginAdmin(); });

  // Tutup Modal saat klik area luar (backdrop)
  on("modalEditAbsen", "click", e => { if (e.target.id === "modalEditAbsen") tutupEditAbsen(); });
  on("modalCabangLogin", "click", e => { if (e.target.id === "modalCabangLogin") tutupLoginCabang(); });
  on("modalLogin", "click", e => { if (e.target.id === "modalLogin") tutupLogin(); });
  on("modalFoto", "click", e => { if (e.target.id === "modalFoto") tutupFoto(); });
  on("modalInfo", "click", e => { if (e.target.id === "modalInfo") tutupModalInfo(); });
  on("modalLogEditJadwal", "click", e => { if (e.target.id === "modalLogEditJadwal") tutupModalLogEdit(); });

  // Event delegation untuk semua data-action & elemen dinamis
  document.addEventListener("click", e => {
    const actEl = e.target.closest("[data-action]");
    if (actEl) {
      const action = actEl.dataset.action;
      switch (action) {
        case "klik-cabang": return klikCabang(actEl.dataset.code, actEl.dataset.label);
        case "kunci-cabang": return kunciCabangAktif();
        case "refresh-wifi-cabang": return refreshJaringanCabang();
        case "reset-sesi-cabang": return resetSesiCabang();
        case "ulang-kamera": return mulaiKameraSelfie();
        case "refresh-log-harian": return muatRekapStaf();
        case "refresh-jadwal-bulanan": return muatGridStaf();
        case "putar-ulang-suara": return putarUlangPengumumanBandara();
        case "ke-log-harian": return keLogHarianDariNotif();
        case "tutup-notif-sukses": return tutupNotifSukses();
        case "ke-beranda": return keBeranda();
        case "keluar-admin": return logoutAdmin();
        case "ke-menu-admin": return kembaliKeMenuAdmin();
        case "refresh-jaringan-admin": return Promise.all([muatCabang(), muatDaftarWifiCabang(), refreshIpTerdeteksi()]);
        case "cek-ulang-ip": return refreshIpTerdeteksi();
        case "buka-form-wifi": return toggleFormTambahWifi(true);
        case "pakai-ip-saat-ini": return pakaiIpSekarangKeForm();
        case "tutup-form-wifi": return toggleFormTambahWifi(false);
        case "simpan-wifi": return simpanWifiBaru();
        case "isi-default-bulan": return isiDefaultBulan();
        case "undo-default-bulan": return kembalikanJadwalSebelumnya();
        case "buka-log-edit": return bukaModalLogEdit();
        case "tutup-log-edit": return tutupModalLogEdit();
        case "refresh-log-grid-admin": return muatLogHariIniDiJadwal();
        case "export-excel": return exportExcelRekapBulanan();
        case "toggle-pass": return togglePassVisibility(actEl.dataset.target, actEl);
        case "simpan-reset-password": return simpanKredensialCabang();
        case "cetak-halaman": return window.print();
        case "refresh-storage": return muatStatusStorage();
        case "simpan-koreksi": return simpanEditAbsenAdmin();
        case "reset-koreksi": return hapusEditAbsenAdmin();
        case "tutup-modal-edit": return tutupEditAbsen();
        case "submit-login-cabang": return submitLoginCabang();
        case "tutup-modal-cabang": return tutupLoginCabang();
        case "submit-login-admin": return loginAdmin();
        case "tutup-modal-login": return tutupLogin();
        case "tutup-modal-foto": return tutupFoto();
        case "tutup-modal-info": return tutupModalInfo();
      }
    }

    const fotoBtn = e.target.closest("[data-foto-open]");
    if (fotoBtn) return bukaFoto(fotoBtn.dataset.fotoOpen, fotoBtn.dataset.fotoCap);

    const toggleBtn = e.target.closest("[data-toggle-publik]");
    if (toggleBtn) return togglePublik(toggleBtn.dataset.togglePublik, toggleBtn.dataset.next === "true");

    const wifiIpBtn = e.target.closest("[data-set-wifi-ip]");
    if (wifiIpBtn) return pakaiIpSekarangUntukWifi(wifiIpBtn.dataset.setWifiIp);

    const wifiDelBtn = e.target.closest("[data-del-wifi]");
    if (wifiDelBtn) return hapusWifiItem(wifiDelBtn.dataset.delWifi, wifiDelBtn.dataset.wifiName);

    const kuasBtn = e.target.closest("[data-kuas]");
    if (kuasBtn) return setKuasJadwal(kuasBtn.dataset.kuas);

    const editBtn = e.target.closest("[data-edit-absen]");
    if (editBtn) {
      if (!bolehEditRekapAbsen()) {
        kirimSystemAlert({
          event_type: "illegal_access",
          severity: "urgent",
          branch_code: cabang || getBranchAdmin() || null,
          staff_name: adminSession?.username || getPelakuEdit(),
          title: "Akses Ilegal Edit Rekap",
          message: `User "${adminSession?.username || getPelakuEdit()}" mencoba mengedit rekap absen ${editBtn.dataset.nama || "-"} (${editBtn.dataset.tgl || "-"}) tanpa akses supermaster.`
        });
        return tampilkanInfo("kamu tidak akses.");
      }
      return bukaEditAbsen(editBtn.dataset.kode, editBtn.dataset.tgl, editBtn.dataset.nama);
    }
    
    const cellTd = e.target.closest("td[data-grid-cell]");
    if (cellTd) return klikSel(cellTd.dataset.staffId, cellTd.dataset.workDate, cellTd.dataset.code);
  });

  document.addEventListener("mousedown", e => {
    const cellTd = e.target.closest("td[data-grid-cell]");
    if (cellTd) mulaiDragSel(cellTd.dataset.staffId, cellTd.dataset.workDate, cellTd.firstElementChild, e);
  });

  document.addEventListener("mouseover", e => {
    const cellTd = e.target.closest("td[data-grid-cell]");
    if (cellTd) masukDragSel(cellTd.dataset.staffId, cellTd.dataset.workDate, cellTd.firstElementChild);
  });
}

document.addEventListener("DOMContentLoaded", bindAllEvents);
