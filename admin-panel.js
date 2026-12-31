/* === ADMIN PANEL (admin-panel.js) === */
const isAdminPanelError = (r) => !r || r.ok === false || Boolean(r.error);

function terapkanHakAksesUiAdmin() {
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => {
    const card = $(`admCard-${k}`);
    if (!card) return;
    const boleh = bolehAksesMenuAdmin(k);
    card.classList.toggle("locked-menu", !boleh);
    card.style.display = boleh ? "" : "none";
  });
}

function keAdmin() {
  if (!isAdmin || !adminSession?.username || !adminSession?.password) {
    $("inUser").value = "";
    $("inPass").value = "";
    $("loginErr").style.display = "none";
    resetPassInputs();
    $("modalLogin").classList.add("open");
    setTimeout(() => $("inUser").focus(), 50);
    return;
  }
  showScr("scrAdmin");
  terapkanHakAksesUiAdmin();
  kembaliKeMenuAdmin();
}

function kembaliKeMenuAdmin() {
  if ($("adminMenuHub")) $("adminMenuHub").style.display = "block";
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "none";
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => $(`a-${k}`)?.classList.remove("active"));
  terapkanHakAksesUiAdmin();
}

async function loginAdmin() {
  const u = $("inUser").value.trim(), p = $("inPass").value, err = $("loginErr");
  err.style.display = "none";
  if (!u || !p) { err.style.display = "block"; err.textContent = "Username dan password wajib diisi."; return; }
  const data = await panggilRpcPublik("verifikasi_login_app", { p_username: u, p_password: p, p_scope: "admin" });
  if (data?.ok) {
    isAdmin = true;
    simpanSesiAdminMemori(data.username || u, p, data.role || "admin", data.branch_code || "");
    tutupLogin();
    showScr("scrAdmin");
    terapkanHakAksesUiAdmin();
    kembaliKeMenuAdmin();
    perbaruiBadgeCabang();
  } else {
    err.style.display = "block";
    err.textContent = data?.pesan || "Username atau password admin salah.";
    kirimSystemAlert({
      event_type: "admin_login_fail", severity: "warning", branch_code: null, staff_name: u,
      title: `Gagal Login Admin (${u})`,
      message: `Percobaan login admin gagal untuk username: ${u}\nAlasan: ${data?.pesan || "Username/password salah."}`
    });
  }
}

async function bukaMenuAdmin(menuKey) {
  if (!isAdmin) return keAdmin();
  if (!bolehAksesMenuAdmin(menuKey)) return tampilkanInfo("Akun Anda tidak memiliki akses ke menu ini.");
  if ($("adminMenuHub")) $("adminMenuHub").style.display = "none";
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "block";
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => $(`a-${k}`)?.classList.toggle("active", k === menuKey));

  const meta = ADMIN_MENU_META[menuKey];
  if (meta && $("topSubTitle")) $("topSubTitle").textContent = `${meta.title} · ${meta.desc}`;

  if (menuKey === "Jaringan") {
    await Promise.all([muatCabang(), muatDaftarWifiCabang(), refreshIpTerdeteksi()]);
  } else if (menuKey === "Jadwal") {
    if (isAdminJadwalSkj() && $("gridCabang")) $("gridCabang").value = "SKJ";
    await onFilterGridAdminChange();
  } else if (menuKey === "Rekap") {
    if (isAdminJadwalSkj() && $("fCabang")) $("fCabang").value = "SKJ";
    await muatRekapAdmin();
  } else if (menuKey === "Akses") {
    isiFormKredensialCabang();
  } else if (menuKey === "Qr") {
    await buatQrCabang();
  } else if (menuKey === "Storage") {
    await muatStatusStorage();
  } else if (menuKey === "LogError") {
    await muatLogErrorAdmin();
  }
}

/* === 1. JARINGAN & WI-FI === */
function toggleFormTambahWifi(show) {
  const box = $("formTambahWifiBox"); if (!box) return;
  box.style.display = show ? "block" : "none";
  if ($("tambahWifiMsg")) $("tambahWifiMsg").style.display = "none";
  if (show && $("wifiIp") && !$("wifiIp").value && ipPublik) $("wifiIp").value = ipPublik;
}
function pakaiIpSekarangKeForm() {
  if (!ipPublik) return tampilkanInfo("IP publik belum terdeteksi. Klik Refresh terlebih dahulu.");
  if ($("wifiIp")) $("wifiIp").value = ipPublik;
}

async function muatDaftarWifiCabang() {
  const tb = $("tbDaftarWifi"); if (!tb) return;
  tb.innerHTML = `<tr><td colspan="6"><span class="pill">Memuat daftar Wi-Fi...</span></td></tr>`;
  try {
    if (!Object.keys(mapCabang).length) await muatCabang();
    const res = await api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&order=is_active.desc,wifi_name.asc", { cache: "no-store" });
    daftarWifi = res.ok ? await res.json() : [];
    const aktif = daftarWifi.filter(w => w.is_active !== false);
    tb.innerHTML = aktif.map((w, idx) => {
      const bCode = kodeCabangDariId(w.branch_id) || "-";
      return `<tr>
        <td class="sticky-no">${idx + 1}</td>
        <td><span class="pill p-ket">${escAttr(bCode)}</span></td>
        <td style="text-align:left;font-weight:600">${escAttr(w.wifi_name || "-")}</td>
        <td><code>${escAttr(w.public_ip || "-")}</code></td>
        <td><span class="pill p-on">Aktif</span></td>
        <td>
          <button type="button" class="btn btn-xs" data-set-wifi-ip="${escAttr(w.id)}">Set IP Ini</button>
          <button type="button" class="btn btn-xs" data-del-wifi="${escAttr(w.id)}" data-wifi-name="${escAttr(w.wifi_name || "")}">Hapus</button>
        </td>
      </tr>`;
    }).join("") || `<tr><td colspan="6"><span class="pill">Belum ada Wi-Fi aktif.</span></td></tr>`;
  } catch {
    tb.innerHTML = `<tr><td colspan="6"><span class="pill">Gagal memuat daftar Wi-Fi.</span></td></tr>`;
  }
}

async function simpanWifiBaru() {
  const bCode = $("tambahWifiCabang")?.value || "MMBC-BGR";
  const bId = mapCabang[bCode]?.id || null;
  const nama = ($("wifiNama")?.value || "").trim();
  const ip = ($("wifiIp")?.value || "").trim();
  if (!nama || !ip) return setBox("tambahWifiMsg", "Nama Wi-Fi dan Nomor IP wajib diisi.", "err");
  if (!bId) return setBox("tambahWifiMsg", "ID cabang belum termuat. Klik Refresh terlebih dahulu.", "err");
  const r = await rpcAdmin("admin_upsert_office_network", { p_id: null, p_branch_id: bId, p_wifi_name: nama, p_public_ip: ip, p_is_active: true });
  if (isAdminPanelError(r)) return setBox("tambahWifiMsg", r?.pesan || "Gagal menyimpan Wi-Fi.", "err");
  if ($("wifiNama")) $("wifiNama").value = "";
  if ($("wifiIp")) $("wifiIp").value = "";
  toggleFormTambahWifi(false);
  setBox("wifiMsg", `Wi-Fi "${nama}" (${ip}) berhasil ditambahkan.`, "ok");
  await muatDaftarWifiCabang();
}

async function pakaiIpSekarangUntukWifi(wifiId) {
  if (!ipPublik) await ambilIp();
  if (!ipPublik) return tampilkanInfo("IP publik saat ini belum terdeteksi.");
  const w = daftarWifi.find(x => String(x.id) === String(wifiId));
  if (!w) return tampilkanInfo("Data Wi-Fi tidak ditemukan.");
  const r = await rpcAdmin("admin_upsert_office_network", { p_id: w.id, p_branch_id: w.branch_id, p_wifi_name: w.wifi_name, p_public_ip: ipPublik, p_is_active: true });
  if (isAdminPanelError(r)) return setBox("wifiMsg", r?.pesan || "Gagal memperbarui IP Wi-Fi.", "err");
  setBox("wifiMsg", `IP "${w.wifi_name}" berhasil diperbarui ke ${ipPublik}.`, "ok");
  await muatDaftarWifiCabang();
}
async function hapusWifiItem(wifiId, wifiName) {
  if (!confirm(`Hapus Wi-Fi "${wifiName || wifiId}"?`)) return;
  const r = await rpcAdmin("admin_delete_office_network", { p_id: wifiId });
  if (isAdminPanelError(r)) return setBox("wifiMsg", r?.pesan || "Gagal menghapus Wi-Fi.", "err");
  setBox("wifiMsg", `Wi-Fi "${wifiName || wifiId}" berhasil dihapus.`, "ok");
  await muatDaftarWifiCabang();
}

async function togglePublik(bCode, nextAllow) {
  const r = await rpcAdmin("admin_toggle_branch_public", { p_branch_code: bCode, p_allow_public_ip: Boolean(nextAllow) });
  if (isAdminPanelError(r)) return setBox("modeMsg", r?.pesan || "Gagal mengubah mode jaringan.", "err");
  setBox("modeMsg", `Mode ${bCode} diubah menjadi ${nextAllow ? "Mode Publik" : "Kunci IP Kantor"}.`, "ok");
  await muatCabang();
}

/* === 2. JADWAL KERJA (GRID & KUAS) === */
function renderToolbarKuas(bCode) {
  const wrap = $("kuasToolbar"); if (!wrap) return;
  const opts = getShiftOptionsByBranch(bCode);
  const clsMap = { OFF: "k-off", CUTI: "k-cuti", M: "k-m", L: "k-l", A: "k-alfa" };
  wrap.innerHTML =
    `<span class="kuas-label">Kuas:</span>` +
    `<button type="button" class="kuas-btn kuas-normal ${kuasAktif === "LOCK" ? "active" : ""}" data-kuas="LOCK">Kunci (Normal)</button>` +
    opts.map(o => `<button type="button" class="kuas-btn ${clsMap[o.toUpperCase()] || ""} ${kuasAktif === o ? "active" : ""}" data-kuas="${escAttr(o)}">${escAttr(o)}</button>`).join("") +
    `<button type="button" class="btn btn-xs btn-log-edit-kuas" style="margin-left:auto" data-action="buka-log-edit">Log Edit</button>`;
  $("wrapGridAdmin")?.classList.toggle("grid-paint-mode", kuasAktif !== "LOCK");
}

function setKuasJadwal(mode) {
  kuasAktif = mode || "LOCK";
  renderToolbarKuas($("gridCabang")?.value || "MMBC-BGR");
}

function catatAuditLogJadwal(teks) {
  try {
    const arr = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]");
    arr.unshift({ t: waktuWibSingkat(), by: getPelakuEdit(), msg: teks });
    sessionStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(arr.slice(0, 60)));
    renderAuditLogJadwal();
  } catch {}
}
function renderAuditLogJadwal() {
  const el = $("isiModalLogEdit"); if (!el) return;
  try {
    const arr = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]");
    el.innerHTML = arr.length
      ? arr.map(x => `<div style="padding:6px 0;border-bottom:1px solid #e2e8f0"><b>${escAttr(x.t)}</b> · ${escAttr(x.by)}<br/>${escAttr(x.msg)}</div>`).join("")
      : "Belum ada perubahan tercatat pada sesi ini.";
  } catch { el.textContent = "Belum ada perubahan tercatat pada sesi ini."; }
}
const bukaModalLogEdit = () => { renderAuditLogJadwal(); $("modalLogEditJadwal")?.classList.add("open"); };
const tutupModalLogEdit = () => $("modalLogEditJadwal")?.classList.remove("open");

async function onFilterGridAdminChange() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const ymVal = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if ($("gridAdminLogoBadge")) $("gridAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  renderToolbarKuas(bCode);
  const isLebaran = ymVal === "LEBARAN-2027";
  const ymLoad = isLebaran ? "2027-03" : ymVal;
  const data = await ambilGrid(bCode, ymLoad);
  gridAdminCache = { ...data, branch: bCode, ym: ymLoad, isLebaran };
  filterBarisJadwalAdmin();
  await muatLogHariIniDiJadwal();
}

function filterBarisJadwalAdmin() {
  const q = ($("cariJadwalAdminInput")?.value || "").trim();
  const { h, body, count } = renderGridHtml(gridAdminCache, true, gridAdminCache.branch, q);
  if ($("thGridAdmin")) $("thGridAdmin").innerHTML = h;
  if ($("tbGridAdmin")) $("tbGridAdmin").innerHTML = body || `<tr><td colspan="${(gridAdminCache.days || 31) + 4}"><span class="pill">Nama staf tidak ditemukan.</span></td></tr>`;
  if ($("infoFilterJadwalAdmin")) $("infoFilterJadwalAdmin").textContent = q ? `Menampilkan ${count} staf` : `${count} staf`;
}

async function simpanBatchGrid(items) {
  if (!items.length || isSavingGrid) return;
  isSavingGrid = true;
  try {
    const r = await rpcAdmin("admin_upsert_schedules", { p_items: items });
    if (isAdminPanelError(r)) return tampilkanInfo(r?.pesan || "Gagal menyimpan jadwal.");
    items.forEach(it => {
      const sid = normStaffId(it.staff_id);
      (gridAdminCache.map[sid] ||= {})[it.work_date] = it.shift_code;
    });
    catatAuditLogJadwal(`Update ${items.length} sel jadwal (${gridAdminCache.branch}).`);
    kirimSystemAlert({
      event_type: "jadwal_edit_alert", severity: "info", branch_code: gridAdminCache.branch, staff_name: getPelakuEdit(),
      title: `Edit Jadwal - ${gridAdminCache.branch}`,
      message: `${getPelakuEdit()} mengubah ${items.length} sel jadwal di ${gridAdminCache.branch}.`
    });
    filterBarisJadwalAdmin();
  } finally { isSavingGrid = false; }
}

function terapkanKuasKeSel(staffId, workDate, pillEl) {
  if (kuasAktif === "LOCK" || !staffId || !workDate) return;
  const key = `${staffId}|${workDate}`;
  pendingPaintMap[key] = { staff_id: staffId, work_date: workDate, shift_code: kuasAktif };
  if (pillEl) { pillEl.textContent = kuasAktif; pillEl.className = `pill ${getShiftPillClass(kuasAktif)} paint-pending`; }
}

function klikSel(staffId, workDate) {
  if (kuasAktif === "LOCK") return;
  simpanBatchGrid([{ staff_id: staffId, work_date: workDate, shift_code: kuasAktif }]);
}

function mulaiDragSel(staffId, workDate, pillEl, e) {
  if (kuasAktif === "LOCK" || e.button !== 0) return;
  e.preventDefault();
  isDraggingKuas = true;
  pendingPaintMap = {};
  terapkanKuasKeSel(staffId, workDate, pillEl);
}
function masukDragSel(staffId, workDate, pillEl) {
  if (isDraggingKuas) terapkanKuasKeSel(staffId, workDate, pillEl);
}
document.addEventListener("mouseup", () => {
  if (!isDraggingKuas) return;
  isDraggingKuas = false;
  const items = Object.values(pendingPaintMap);
  pendingPaintMap = {};
  if (items.length) simpanBatchGrid(items);
});

async function isiDefaultBulan() {
  if (gridAdminCache.isLebaran) return tampilkanInfo("Isi Default tidak berlaku di tampilan Lebaran.");
  const { branch, y, m, days, staff, map } = gridAdminCache;
  if (!confirm(`Isi default jadwal ${branch} untuk ${namaBulanYm(gridAdminCache.ym)}?`)) return;
  backupJadwalBulan = JSON.parse(JSON.stringify(map));
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "inline-flex";
  const rows = [];
  staff.forEach((s, idx) => {
    const sid = normStaffId(s.id);
    const defShift = branch === "SKJ" ? "On" : (branch === "MMBC-PDG" ? tentukanShiftDefaultPdg(s, idx) : (s.default_shift || "S1"));
    for (let d = 1; d <= days; d++) {
      const tgl = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (!map[sid]?.[tgl] || map[sid][tgl] === "-") rows.push({ staff_id: s.id, work_date: tgl, shift_code: defShift });
    }
  });
  if (!rows.length) return tampilkanInfo("Semua sel jadwal bulan ini sudah terisi.");
  await simpanBatchGrid(rows);
}

async function kembalikanJadwalSebelumnya() {
  if (!backupJadwalBulan) return;
  const rows = [];
  Object.entries(backupJadwalBulan).forEach(([sid, dates]) => {
    Object.entries(dates || {}).forEach(([work_date, shift_code]) => rows.push({ staff_id: sid, work_date, shift_code }));
  });
  backupJadwalBulan = null;
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "none";
  if (rows.length) await simpanBatchGrid(rows);
}

async function muatLogHariIniDiJadwal() {
  const tb = $("tbLogHariIniGrid"), tgl = tglWib(), bCode = $("gridCabang")?.value || "MMBC-BGR";
  if (!tb) return;
  if ($("lblTglLogGrid")) $("lblTglLogGrid").textContent = `${bCode} · ${tgl}`;
  try {
    const res = await api("rpc/get_log_harian_publik", { method: "POST", body: JSON.stringify({ p_branch_code: bCode, p_ym: tgl.slice(0, 7) }) });
    const rows = res.ok ? (await res.json()).filter(x => toYmd(x.tanggal || x.attendance_date) === tgl) : [];
    tb.innerHTML = rows.map((x, idx) => `<tr><td class="sticky-no">${idx + 1}</td><td style="text-align:left;font-weight:600">${escAttr(x.nama_staf || x.full_name || "-")}</td><td>${escAttr(fmtJamMenit(x.jam_masuk))}</td><td>${escAttr(fmtJamMenit(x.jam_pulang))}</td><td><span class="pill">${escAttr(bersihEmojiStatus(x.status_shift || x.status || "-"))}</span></td><td>${escAttr(x.lokasi || x.location_note || "-")}</td></tr>`).join("")
      || `<tr><td colspan="6"><span class="pill">Belum ada absensi hari ini.</span></td></tr>`;
  } catch { tb.innerHTML = `<tr><td colspan="6"><span class="pill">Gagal memuat log hari ini.</span></td></tr>`; }
}

/* === 3. REKAPITULASI & EXPORT EXCEL === */
async function muatRekapAdmin() {
  const bCode = $("fCabang")?.value || "MMBC-BGR", ym = $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN;
  if ($("rekapAdminMsg")) $("rekapAdminMsg").style.display = "none";
  const r = await rpcAdmin("rpc_get_rekap_absensi", { p_branch_code: bCode, p_bulan: ym });
  if (isAdminPanelError(r)) return setBox("rekapAdminMsg", r?.pesan || "Gagal memuat rekap absensi.", "err");
  const rows = Array.isArray(r) ? r : (Array.isArray(r?.rows) ? r.rows : []);
  const isSkj = isSkjCode(bCode), mapStaf = {};
  rows.forEach(x => {
    const kd = normCode(x.id_staf || x.staff_code || x.nama_staf);
    const s = (mapStaf[kd] ||= { kode: kd, nama: x.nama_staf || x.full_name || "-", hadir: 0, telat: 0, menit: 0 });
    const st = bersihEmojiStatus(x.status_shift || x.status || "");
    if (isHadirSahRow(x.jam_masuk, st, x.status_mode || "asli")) s.hadir += 1;
    if (/terlambat|telat|tlt/i.test(st) && x.status_mode !== "tidak_terlambat") s.telat += 1;
    s.menit += hitungMenitKerja(fmtJamMenit(x.jam_masuk), fmtJamMenit(x.jam_pulang), x.rehat_menit || 0);
  });
  rekapBulanCache = { cabang: bCode, ym, labelBln: namaBulanYm(ym), isSkj, tarif: isSkj ? 0 : UANG_MAKAN_HARIAN, staffSummary: Object.values(mapStaf), absenRows: rows };
  renderRekapBulanan();
}

function renderRekapBulanan() {
  const q = ($("cariRekapInput")?.value || "").trim().toLowerCase();
  const { staffSummary, absenRows, isSkj, tarif, labelBln } = rekapBulanCache;
  const filtSum = q ? staffSummary.filter(s => s.nama.toLowerCase().includes(q)) : staffSummary;
  const filtRows = q ? absenRows.filter(x => String(x.nama_staf || x.full_name || "").toLowerCase().includes(q)) : absenRows;
  if ($("infoRingkasanBulan")) $("infoRingkasanBulan").textContent = `${labelBln} · ${filtSum.length} staf`;
  if ($("infoJumlahAbsenBulan")) $("infoJumlahAbsenBulan").textContent = `${filtRows.length} baris`;
  if ($("thRekapPerStaf")) {
    $("thRekapPerStaf").innerHTML = `<tr><th class="sticky-no">No</th><th class="sticky-n">Nama Staf</th><th>Hadir</th><th>Telat</th><th>Total Jam</th>${isSkj ? "" : "<th>Uang Makan</th>"}</tr>`;
  }
  if ($("tbRekapPerStaf")) {
    $("tbRekapPerStaf").innerHTML = filtSum.map((s, idx) => `<tr><td class="sticky-no">${idx + 1}</td><td class="sticky-n">${escAttr(s.nama)}</td><td>${s.hadir}</td><td>${s.telat}</td><td>${fmtDurasi(s.menit)}</td>${isSkj ? "" : `<td>${escAttr(rp(s.hadir * tarif))}</td>`}</tr>`).join("")
      || `<tr><td colspan="${isSkj ? 5 : 6}"><span class="pill">Belum ada data.</span></td></tr>`;
  }
  if ($("tbSemuaAbsenBulan")) {
    $("tbSemuaAbsenBulan").innerHTML = filtRows.map((x, idx) => {
      const tgl = toYmd(x.tanggal || x.attendance_date), nama = x.nama_staf || x.full_name || "-", kd = normCode(x.id_staf || x.staff_code);
      const jamM = fmtJamMenit(x.jam_masuk), jamP = fmtJamMenit(x.jam_pulang), dur = fmtDurasi(hitungMenitKerja(jamM, jamP, x.rehat_menit || 0));
      const foto = ambilFotoRow(x);
      return `<tr>
        <td>${idx + 1}</td><td>${escAttr(tgl)}</td><td class="sticky-n">${escAttr(nama)}</td>
        <td>${escAttr(jamM)}</td><td>${escAttr(jamP)}</td><td>${escAttr(dur)}</td>
        <td><span class="pill">${escAttr(bersihEmojiStatus(x.status_shift || x.status || "-"))}</span></td>
        <td>${renderFotoAdminCell(foto, nama, tgl)}</td>
        <td>${escAttr(x.keterangan || "-")}</td><td>${escAttr(x.diubah_oleh || "-")}</td>
        <td>${bolehEditRekapAbsen() ? `<button type="button" class="btn btn-xs" data-edit-absen="1" data-kode="${escAttr(kd)}" data-tgl="${escAttr(tgl)}" data-nama="${escAttr(nama)}">Edit</button>` : `-`}</td>
      </tr>`;
    }).join("") || `<tr><td colspan="11"><span class="pill">Belum ada log absensi bulan ini.</span></td></tr>`;
    hydrateFotoThumbs();
  }
}

async function hydrateFotoThumbs() {
  for (const img of document.querySelectorAll("#tbSemuaAbsenBulan img[data-foto-raw]")) {
    const raw = img.getAttribute("data-foto-raw"); if (!raw) continue;
    const url = await ambilSignedUrlFoto(raw, 3600);
    if (url && isSafeUrl(url)) img.src = url;
  }
}

function bukaEditAbsen(kode, tgl, nama) {
  editTarget = { kode, tgl, nama };
  if ($("judulEditAbsen")) $("judulEditAbsen").textContent = `Edit Absensi · ${nama}`;
  if ($("infoEditAbsen")) $("infoEditAbsen").textContent = `${kode} · ${tgl}`;
  if ($("editKeterangan")) $("editKeterangan").value = "";
  $("modalEditAbsen")?.classList.add("open");
}
const tutupEditAbsen = () => { editTarget = null; $("modalEditAbsen")?.classList.remove("open"); };

async function simpanEditAbsenAdmin() {
  if (!editTarget) return;
  const r = await rpcAdmin("admin_edit_absen", {
    p_staff_code: editTarget.kode, p_attendance_date: editTarget.tgl,
    p_status_mode: $("editStatusPilihan")?.value || "tidak_terlambat",
    p_admin_note: ($("editKeterangan")?.value || "").trim(),
    p_break_minutes: Number($("editRehatMenit")?.value || 0)
  });
  if (isAdminPanelError(r)) return tampilkanInfo(r?.pesan || "Gagal menyimpan koreksi.");
  tutupEditAbsen(); await muatRekapAdmin();
}
async function hapusEditAbsenAdmin() {
  if (!editTarget) return;
  const r = await rpcAdmin("admin_edit_absen", {
    p_staff_code: editTarget.kode, p_attendance_date: editTarget.tgl,
    p_status_mode: "asli", p_admin_note: "", p_break_minutes: 0
  });
  if (isAdminPanelError(r)) return tampilkanInfo(r?.pesan || "Gagal mereset koreksi.");
  tutupEditAbsen(); await muatRekapAdmin();
}
function exportExcelRekapBulanan() {
  const { cabang: bc, ym, absenRows } = rekapBulanCache;
  if (!absenRows.length) return tampilkanInfo("Tidak ada data rekap untuk diexport.");
  const rowsHtml = absenRows.map((x, i) => `<tr><td>${i + 1}</td><td>${escExcel(toYmd(x.tanggal || x.attendance_date))}</td><td>${escExcel(x.nama_staf || x.full_name || "-")}</td><td>${escExcel(fmtJamMenit(x.jam_masuk))}</td><td>${escExcel(fmtJamMenit(x.jam_pulang))}</td><td>${escExcel(bersihEmojiStatus(x.status_shift || x.status || "-"))}</td><td>${escExcel(x.keterangan || "-")}</td></tr>`).join("");
  const html = `<html><head><meta charset="utf-8"/></head><body><table border="1"><tr><th>No</th><th>Tanggal</th><th>Nama Staf</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Keterangan</th></tr>${rowsHtml}</table></body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([html], { type: "application/vnd.ms-excel" }));
  a.download = `Rekap_${bc}_${ym}.xls`;
  a.click();
}

/* === 4. RESET PASSWORD, QR, STORAGE & LOG ERROR === */
function isiFormKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const defUser = { "MMBC-BGR": "bgr", "SKJ": "skj", "MMBC-PDG": "pdg" }[bCode] || "";
  if ($("aksesUserInput")) $("aksesUserInput").value = defUser;
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
  if ($("aksesMsg")) $("aksesMsg").style.display = "none";
}
async function simpanKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const u = ($("aksesUserInput")?.value || "").trim(), p = $("aksesPassInput")?.value || "";
  if (!u) return setBox("aksesMsg", "Username wajib diisi.", "err");
  const r = await rpcAdmin("simpan_user_app", { p_username: u, p_password: p || null, p_role: "staff", p_branch_code: bCode });
  if (isAdminPanelError(r)) return setBox("aksesMsg", r?.pesan || "Gagal menyimpan kredensial.", "err");
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
  setBox("aksesMsg", `Kredensial ${bCode} (${u}) berhasil diperbarui.`, "ok");
}

async function buatQrCabang() {
  const bCode = $("qrCabang")?.value || "MMBC-BGR", grid = $("qrGrid");
  if ($("qrAdminLogoBadge")) $("qrAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  if (!grid) return;
  grid.innerHTML = `<div class="pill">Memuat QR staf...</div>`;
  try {
    if (!mapCabang[bCode]?.id) await muatCabang();
    const bId = mapCabang[bCode]?.id || "";
    const res = await api(`staff?select=staff_code,full_name,sort_order&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=sort_order.asc,staff_code.asc`, { cache: "no-store" });
    const list = urutkanStafCabang(res.ok ? await res.json() : []);
    if ($("qrInfo")) $("qrInfo").textContent = `${list.length} QR staf aktif (${bCode})`;
    grid.innerHTML = list.map((s, idx) => `<div class="qr-item idcard-item ${bCode === "SKJ" ? "idcard-skj" : ""}"><div class="idcard-header"><div class="idcard-logo">${renderLogoMark(bCode, "sm")}</div><div class="idcard-brand"><div class="idcard-company">${escAttr(CAPSUP_CABANG[bCode] || bCode)}</div><div class="idcard-sub">ABSENSI QR STAFF</div></div></div><div class="idcard-body"><div class="idcard-qr-wrap" id="qrBox-${idx}"></div><div class="idcard-name">${escAttr(s.full_name || "-")}</div><div class="idcard-code">${escAttr(s.staff_code)}</div></div><div class="idcard-footer">Scan QR untuk Absen Masuk &amp; Pulang</div></div>`).join("");
    if (window.QRCode) list.forEach((s, idx) => { const box = $(`qrBox-${idx}`); if (box) new QRCode(box, { text: s.staff_code, width: 120, height: 120 }); });
  } catch { grid.innerHTML = `<div class="pill">Gagal memuat QR staf.</div>`; }
}

async function muatStatusStorage() {
  const banner = $("storageAlarmBanner"), wrap = $("storageCardsWrap"); if (!wrap) return;
  wrap.innerHTML = `<div class="pill">Mengecek kapasitas Supabase...</div>`;
  const res = await rpcAdmin("cek_kapasitas_supabase", {});
  if (isAdminPanelError(res)) {
    wrap.innerHTML = "";
    return setBox("storageAlarmBanner", res?.pesan || "Gagal mengecek kapasitas storage.", "err");
  }
  const dbMb = Number(res.db_size_mb ?? res.db_mb ?? res.database_mb ?? 0);
  const stMb = Number(res.storage_size_mb ?? res.storage_mb ?? res.bucket_mb ?? 0);
  const totalFile = Number(res.total_file ?? res.total_files ?? res.file_count ?? 0);
  const dbPct = Math.min(100, (dbMb / 500) * 100), stPct = Math.min(100, (stMb / 1024) * 100);
  const warn = dbPct >= 80 || stPct >= 80;
  if (banner) {
    banner.style.display = "block";
    banner.className = `box ${warn ? "err" : "ok"}`;
    banner.textContent = warn ? "Peringatan: Kuota Supabase sudah mendekati batas (>= 80%)." : "Kapasitas database & storage Supabase masih aman.";
  }
  wrap.innerHTML = `
    <div class="card" style="margin:0"><div class="card-title">Database PostgreSQL</div><div style="font-size:22px;font-weight:800;margin:8px 0">${dbMb.toFixed(2)} MB <span style="font-size:12px;color:var(--muted)">/ 500 MB (${dbPct.toFixed(1)}%)</span></div></div>
    <div class="card" style="margin:0"><div class="card-title">Storage Foto (${BUCKET})</div><div style="font-size:22px;font-weight:800;margin:8px 0">${stMb.toFixed(2)} MB <span style="font-size:12px;color:var(--muted)">/ 1024 MB (${stPct.toFixed(1)}%)</span></div><div class="card-desc">Total file tersimpan: ${totalFile}</div></div>`;
}

async function muatLogErrorAdmin() {
  const tb = $("tbLogErrorAdmin");
  if (!tb) return;
  const filterTipe = $("filterTipeLogError")?.value || "";
  tb.innerHTML = `<tr><td colspan="7"><span class="pill p-s">Memuat log error &amp; alert...</span></td></tr>`;

  try {
    const res = await rpcAdmin("admin_get_system_alerts", {
      p_event_type: filterTipe || null,
      p_limit: 100
    });
    if (!res || res.ok === false) {
      tb.innerHTML = `<tr><td colspan="7"><span class="pill p-off">${escAttr(res?.pesan || "Gagal memuat log error.")}</span></td></tr>`;
      return;
    }

      if (String(getRoleAdmin() || "").trim().toLowerCase() === "supermaster") {
  try {
    await api("rpc/mark_alerts_read", { method: "POST", body: "{}" });
    if ($("notifBellBeranda")) $("notifBellBeranda").style.display = "none";
  } catch (e) {
    console.error("Gagal mark_alerts_read:", e);
  }
}
    const rows = Array.isArray(res.data) ? res.data : [];
    if (!rows.length) {
      tb.innerHTML = `<tr><td colspan="7"><span class="pill p-s">Belum ada log error/alert tercatat.</span></td></tr>`;
      return;
    }

    tb.innerHTML = rows.map((row, idx) => {
      const waktu = row.created_at
        ? new Date(row.created_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })
        : "-";
      const sevCls = row.severity === "urgent" ? "p-alfa" : row.severity === "warning" ? "p-off" : "p-ket";
      return `<tr>
        <td class="sticky-no">${idx + 1}</td>
        <td><span class="pill p-ket-mono">${escAttr(waktu)}</span></td>
        <td><span class="pill ${sevCls}">${escAttr(row.event_type || "-")}</span></td>
        <td><span class="pill p-ket">${escAttr(row.branch_code || "-")}</span></td>
        <td style="text-align:left;font-weight:600">${escAttr(row.staff_name || "-")}</td>
        <td style="text-align:left;font-weight:600">${escAttr(row.title || "-")}</td>
        <td style="text-align:left;white-space:normal;min-width:220px;max-width:340px">${escAttr(row.message || "-")}</td>
      </tr>`;
    }).join("");
  } catch {
    tb.innerHTML = `<tr><td colspan="7"><span class="pill p-off">Kesalahan jaringan saat memuat log.</span></td></tr>`;
  }
}
