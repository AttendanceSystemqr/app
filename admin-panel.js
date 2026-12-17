/* admin-panel.js - Modul Panel Admin QR Code Attendance System */
document.addEventListener("mouseup", () => {
  if (typeof isDraggingKuas !== "undefined" && isDraggingKuas && typeof selesaiDragSel === "function") {
    selesaiDragSel();
  }
});

function muatAuditLog() {
  try { return JSON.parse(localStorage.getItem(AUDIT_LOG_KEY) || "[]") || []; } catch { return []; }
}

function catatAuditEdit(kategori, target, detail) {
  const pelaku = getPelakuEdit();
  const entry = { waktu: waktuWibSingkat(), pelaku, kategori, target, detail };
  const list = [entry, ...muatAuditLog()].slice(0, 60);
  try { localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(list)); } catch {}
  renderAuditLogJadwal();
  return entry;
}

function renderAuditLogJadwal() {
  const box = $("logPerubahanJadwal");
  if (!box) return;
  const items = muatAuditLog().filter(x => x.kategori === "Jadwal").slice(0, 8);
  if (!items.length) {
    box.innerHTML = `<b>Log Perubahan Jadwal:</b> Belum ada perubahan tercatat pada sesi ini.`;
    return;
  }
  box.innerHTML = `<b>Log Perubahan Jadwal (Siapa yang Edit):</b>` + items.map(it =>
    `<div class="audit-item"><b>${escAttr(it.pelaku)}</b> mengubah <b>${escAttr(it.target)}</b> (${escAttr(it.detail)}) · <span style="color:#64748b">${escAttr(it.waktu)} WIB</span></div>`
  ).join("");
}

function getEditorAbsenLabel(kd, tg) {
  const hit = muatAuditLog().find(x => x.kategori === "Absensi" && x.target === `${normCode(kd)}_${normDate(tg)}`);
  return hit ? `${hit.pelaku}` : "-";
}

function sinkronkanLabelTombolDashboard() {
  document.querySelectorAll("[data-btn-dashboard], #btnPanelAdmin, #btnKeAdmin").forEach(el => {
    if (el && el.tagName === "BUTTON") el.textContent = "Dashboard";
  });
}

function terapkanHakAksesUiAdmin() {
  sinkronkanLabelTombolDashboard();
  const full = punyaAksesPenuhAdmin();
  const u = adminSession?.username || "Admin";
  if ($("infoHakAksesAdmin")) {
    $("infoHakAksesAdmin").textContent = full
      ? `Login: ${u} · Hak Akses Penuh`
      : `Login: ${u} · Hak Akses Terbatas (Hanya Jaringan & IP)`;
  }
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr"].forEach(k => {
    const card = $("admCard-" + k);
    if (!card) return;
    const allowed = bolehAksesMenuAdmin(k);
    card.disabled = !allowed;
    card.classList.toggle("locked-menu", !allowed);
    card.title = allowed ? "" : "Menu terkunci untuk user admin ini (hanya Jaringan & IP)";
  });
}

function refreshGridAdminView(bCode = "") {
  const b = bCode || gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
  const { h, body } = renderGridHtml(gridAdminCache, true, b);
  $("thGridAdmin").innerHTML = h;
  $("tbGridAdmin").innerHTML = body;
  renderAuditLogJadwal();
}

async function muatSemuaThumbnailRekap() {
  const imgs = Array.from(document.querySelectorAll("#tbSemuaAbsenBulan img[data-foto-raw]"));
  await Promise.all(imgs.map(async img => {
    const signedUrl = await ambilSignedUrlFoto(img.getAttribute("data-foto-raw") || "", 3600);
    if (isSafeUrl(signedUrl)) {
      img.onerror = () => { img.style.display = "none"; if (img.parentElement) img.parentElement.innerHTML = `<span style="color:#e2e8f0;font-size:10px;font-weight:700">Foto</span>`; };
      img.src = signedUrl;
    } else if (img.parentElement) {
      img.parentElement.innerHTML = `<span style="color:#e2e8f0;font-size:10px;font-weight:700">Foto</span>`;
    }
  }));
}

function kembaliKeMenuAdmin() {
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr"].forEach(k => {
    const p = $("a-" + k);
    if (p) p.classList.remove("active");
  });
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "none";
  if ($("adminMenuHub")) $("adminMenuHub").style.display = "block";
  terapkanHakAksesUiAdmin();
  setTema("");
}

async function keAdmin() {
  sinkronkanLabelTombolDashboard();
  if (!isAdmin) {
    $("inUser").value = "";
    $("inPass").value = "";
    $("loginErr").style.display = "none";
    resetPassInputs();
    $("modalLogin").classList.add("open");
    return;
  }
  await tutupKamera();
  await hentikanKameraSelfie();
  setTema("");
  showScr("scrAdmin");
  kembaliKeMenuAdmin();
  siapkanSemuaDropdownBulan(BULAN_MULAI_DROPDOWN);
  if (!ipPublik) await ambilIp();
  tampilkanIpKeUi();
}

async function loginAdmin() {
  const u = $("inUser").value.trim();
  const p = $("inPass").value;
  const e = $("loginErr");
  e.style.display = "none";
  if (!u || !p) {
    e.style.display = "block";
    e.textContent = "Username dan password wajib diisi.";
    return;
  }
  const data = await panggilRpcPublik("verifikasi_login_app", {
    p_username: u,
    p_password: p,
    p_scope: "admin",
    p_branch_code: null
  });
  if (data?.ok) {
    isAdmin = true;
    simpanSesiAdminMemori(data.username || u, p, data.role || "");
    perbaruiBadgeCabang();
    tutupLogin();
    await keAdmin();
  } else {
    e.style.display = "block";
    e.textContent = data?.pesan || "Username atau password salah.";
  }
}

async function bukaMenuAdmin(t) {
  if (!isAdmin) return keAdmin();
  if (!bolehAksesMenuAdmin(t)) {
    return alert("Akun admin ini hanya memiliki hak akses ke menu Jaringan & IP.");}
