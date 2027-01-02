// ADMIN PANEL LOGIC (admin-panel.js)
// Terhubung dengan app.js, index.html & Supabase RPC

function renderAuditLogJadwal() {
  const el = $("isiModalLogEdit");
  if (!el) return;
  let list = [];
  try {
    list = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]") || [];
  } catch { list = []; }

  if (!list.length) {
    el.innerHTML = "Belum ada perubahan tercatat pada sesi ini.";
    return;
  }
  el.innerHTML = list.map(item => `
    <div style="padding:6px 0;border-bottom:1px solid #e2e8f0">
      <div><b>${escAttr(item.waktu || "-")}</b> · <span>${escAttr(item.pelaku || "-")}</span> (${escAttr(item.cabang || "-")})</div>
      <div>${escAttr(item.detail || "-")}</div>
    </div>
  `).join("");
}

function catatAuditLogJadwal(cabangCode, detail) {
  let list = [];
  try {
    list = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]") || [];
  } catch { list = []; }
  list.unshift({
    waktu: waktuWibSingkat(),
    pelaku: getPelakuEdit(),
    cabang: cabangCode || "-",
    detail: detail || "-"
  });
  if (list.length > 50) list = list.slice(0, 50);
  try {
    sessionStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(list));
  } catch {}
  renderAuditLogJadwal();
}

function bukaModalLogEdit() {
  renderAuditLogJadwal();
  $("modalLogEditJadwal")?.classList.add("open");
}
function tutupModalLogEdit() {
  $("modalLogEditJadwal")?.classList.remove("open");
}

function terapkanHakAksesUiAdmin() {
  const role = getRoleAdmin();
  const branch = getBranchAdmin();
  const isSkjOnly = (role === "admin" && branch === "SKJ") || (typeof isAdminJadwalSkj === "function" && isAdminJadwalSkj());
  const infoEl = $("infoHakAksesAdmin");
  if (infoEl) {
    const namaAktif = adminSession?.username || "Admin";
    infoEl.textContent = `hallo: ${namaAktif}`;
  }

  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(menuKey => {
    const btn = $(`admCard-${menuKey}`);
    if (!btn) return;
    const boleh = bolehAksesMenuAdmin(menuKey);
    btn.classList.toggle("locked-menu", !boleh);
    btn.disabled = !boleh;
  });

    ["gridCabang", "fCabang"].forEach(id => {
    const sel = $(id);
    if (!sel) return;
    if (isSkjOnly) {
      sel.value = "SKJ";
      sel.disabled = true;
    } else {
      sel.disabled = false;
    }
  });
}
async function keAdmin() {
  if (isAdmin && adminSession?.username && adminSession?.password) {
    showScr("scrAdmin");
    terapkanHakAksesUiAdmin();
    kembaliKeMenuAdmin();
    return;
  }
  $("inUser").value = "";
  $("inPass").value = "";
  $("loginErr").style.display = "none";
  resetPassInputs();
  $("modalLogin").classList.add("open");
  setTimeout(() => $("inUser").focus(), 50);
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
  let clientIp = (typeof ipPublik !== "undefined" && ipPublik) ? ipPublik : "";
  if (!clientIp) {
    try {
      const resIp = await fetch("https://api.ipify.org?format=json");
      const jsonIp = await resIp.json();
      clientIp = jsonIp?.ip || "";
      if (typeof ipPublik !== "undefined" && clientIp) ipPublik = clientIp;
    } catch (_) {
      clientIp = "";
    }
  }

  const data = await panggilRpcPublik("verifikasi_login_app", {
    p_username: u,
    p_password: p,
    p_scope: "admin",
    p_branch_code: null,
    p_client_ip: clientIp
  });

  if (data?.ok) {
    isAdmin = true;
    simpanSesiAdminMemori(data.username || u, p, data.role || "admin", data.branch_code || "");
    tutupLogin();
    showScr("scrAdmin");
    terapkanHakAksesUiAdmin();
    kembaliKeMenuAdmin();
  } else {
    e.style.display = "block";
    e.textContent = data?.pesan || "Username atau password admin salah.";
  }
}
function kembaliKeMenuAdmin() {
  $("adminMenuHub").style.display = "block";
  $("adminDetailStage").style.display = "none";
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => {
    $(`a-${k}`)?.classList.remove("active");
  });
}

function getBulanBerjalan() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

async function bukaMenuAdmin(menuKey) {
  if (!bolehAksesMenuAdmin(menuKey)) {
    kirimSystemAlert({
      event_type: "illegal_access",
      severity: "urgent",
      branch_code: getBranchAdmin() || null,
      staff_name: adminSession?.username || "-",
      title: `Akses Ilegal Menu Admin: ${menuKey}`,
      message: `Akun "${adminSession?.username || "-"}" mencoba membuka menu "${menuKey}" tanpa izin.`
    });
    return tampilkanInfo("Anda tidak memiliki hak akses ke menu ini.");
  }

  $("adminMenuHub").style.display = "none";
  $("adminDetailStage").style.display = "block";
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => {
    $(`a-${k}`)?.classList.toggle("active", k === menuKey);
  });

  const meta = ADMIN_MENU_META[menuKey] || { title: menuKey, desc: "" };
  if ($("adminMenuBannerTitle")) $("adminMenuBannerTitle").textContent = meta.title;
  if ($("adminMenuBannerDesc")) $("adminMenuBannerDesc").textContent = meta.desc;

  const blnSekarang = getBulanBerjalan();

  if (menuKey === "Jaringan") {
    await Promise.all([muatCabang(), muatDaftarWifiCabang(), refreshIpTerdeteksi()]);
  } else if (menuKey === "Jadwal") {
    if (isAdminJadwalSkj() && $("gridCabang")) {
      $("gridCabang").value = "SKJ";
      $("gridCabang").disabled = true;
    }
    const selBlnJadwal = $("blnAdminSelect");
    if (selBlnJadwal && [...selBlnJadwal.options].some(opt => opt.value === blnSekarang)) {
      selBlnJadwal.value = blnSekarang;
    }
    await onFilterGridAdminChange();
  } else if (menuKey === "Rekap") {
    if (isAdminJadwalSkj() && $("fCabang")) {
      $("fCabang").value = "SKJ";
      $("fCabang").disabled = true;
    }
    const selBlnRekap = $("fBulanSelect");
    if (selBlnRekap && [...selBlnRekap.options].some(opt => opt.value === blnSekarang)) {
      selBlnRekap.value = blnSekarang;
    }
    await muatRekapAdmin();
  } else if (menuKey === "Akses") {
    await isiFormKredensialCabang();
  } else if (menuKey === "Qr") {
    await buatQrCabang();
  } else if (menuKey === "Storage") {
    await muatStatusStorage();
  } else if (menuKey === "LogError") {
    await muatLogErrorAdmin();
  }
}
// ---------- MENU: JARINGAN & WI-FI ----------
async function muatDaftarWifiCabang() {
  const tb = $("tbDaftarWifi");
  if (!tb) return;
  tb.innerHTML = `<tr><td colspan="6"><span class="pill">Memuat daftar Wi-Fi...</span></td></tr>`;
  try {
    if (!Object.keys(mapCabang).length) await muatCabang();
    const r = await api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&order=wifi_name.asc", { cache: "no-store" });
    if (!r.ok) {
      tb.innerHTML = `<tr><td colspan="6"><span class="pill">Gagal memuat daftar Wi-Fi (HTTP ${r.status}).</span></td></tr>`;
      return;
    }
    daftarWifi = await r.json();
    if (!Array.isArray(daftarWifi) || !daftarWifi.length) {
      tb.innerHTML = `<tr><td colspan="6"><span class="pill">Belum ada data Wi-Fi terdaftar.</span></td></tr>`;
      return;
    }
    tb.innerHTML = daftarWifi.map((w, idx) => {
      const bCode = kodeCabangDariId(w.branch_id) || "-";
      const ipTxt = w.public_ip || "-";
      return `<tr>
        <td class="sticky-no">${idx + 1}</td>
        <td><span class="pill p-ket">${escAttr(bCode)}</span></td>
        <td style="text-align:left;font-weight:600">${escAttr(w.wifi_name || "-")}</td>
        <td><span class="pill p-ket-mono">${escAttr(ipTxt)}</span></td>
        <td><span class="pill ${w.is_active ? "p-on" : "p-off"}">${w.is_active ? "Aktif" : "Nonaktif"}</span></td>
        <td>
          <div class="flex-row" style="justify-content:center;gap:6px">
            <button type="button" class="btn btn-xs" data-set-wifi-ip="${escAttr(w.id)}">Set IP Ini</button>
            <button type="button" class="btn btn-xs" data-del-wifi="${escAttr(w.id)}" data-wifi-name="${escAttr(w.wifi_name || "")}">Hapus</button>
          </div>
        </td>
      </tr>`;
    }).join("");
  } catch {
    tb.innerHTML = `<tr><td colspan="6"><span class="pill">Kesalahan jaringan saat memuat Wi-Fi.</span></td></tr>`;
  }
}

function toggleFormTambahWifi(show) {
  const box = $("formTambahWifiBox");
  if (box) box.style.display = show ? "block" : "none";
  if ($("tambahWifiMsg")) $("tambahWifiMsg").style.display = "none";
  if (show && $("wifiIp") && ipPublik) $("wifiIp").value = ipPublik;
}

function pakaiIpSekarangKeForm() {
  if (!ipPublik) return tampilkanInfo("IP publik belum terdeteksi. Klik Refresh terlebih dahulu.");
  if ($("wifiIp")) $("wifiIp").value = ipPublik;
}

async function simpanWifiBaru() {
  const bCode = $("tambahWifiCabang")?.value || "MMBC-BGR";
  const wifiName = $("wifiNama")?.value.trim();
  const wifiIp = $("wifiIp")?.value.trim();
  if (!wifiName || !wifiIp) return setBox("tambahWifiMsg", "Nama Wi-Fi dan Nomor IP wajib diisi.", "err");
  if (!mapCabang[bCode]?.id) await muatCabang();
  const branchId = mapCabang[bCode]?.id;
  if (!branchId) return setBox("tambahWifiMsg", "Branch ID tidak ditemukan.", "err");

  const res = await rpcAdmin("admin_upsert_office_network", {
    p_id: null,
    p_branch_id: branchId,
    p_wifi_name: wifiName,
    p_public_ip: wifiIp,
    p_is_active: true
  });
  if (res?.ok !== false) {
    setBox("tambahWifiMsg", `Wi-Fi "${wifiName}" berhasil disimpan.`, "ok");
    if ($("wifiNama")) $("wifiNama").value = "";
    toggleFormTambahWifi(false);
    await muatDaftarWifiCabang();
  } else {
    setBox("tambahWifiMsg", res?.pesan || "Gagal menyimpan Wi-Fi.", "err");
  }
}

async function pakaiIpSekarangUntukWifi(wifiId) {
  const item = daftarWifi.find(w => String(w.id) === String(wifiId));
  if (!item) return tampilkanInfo("Data Wi-Fi tidak ditemukan.");
  if (!ipPublik) await ambilIp();
  if (!ipPublik) return tampilkanInfo("IP publik belum terdeteksi. Coba klik Refresh.");

  const res = await rpcAdmin("admin_upsert_office_network", {
    p_id: item.id,
    p_branch_id: item.branch_id,
    p_wifi_name: item.wifi_name,
    p_public_ip: ipPublik,
    p_is_active: true
  });
  if (res?.ok !== false) {
    setBox("wifiMsg", `IP untuk "${item.wifi_name}" diperbarui ke ${ipPublik}.`, "ok");
    await muatDaftarWifiCabang();
  } else {
    setBox("wifiMsg", res?.pesan || "Gagal memperbarui IP Wi-Fi.", "err");
  }
}

async function hapusWifiItem(wifiId, wifiName) {
  if (!confirm(`Hapus Wi-Fi "${wifiName || wifiId}"?`)) return;
  const res = await rpcAdmin("admin_delete_office_network", { p_id: wifiId });
  if (res?.ok !== false) {
    setBox("wifiMsg", `Wi-Fi "${wifiName}" dihapus.`, "ok");
    await muatDaftarWifiCabang();
  } else {
    setBox("wifiMsg", res?.pesan || "Gagal menghapus Wi-Fi.", "err");
  }
}

async function togglePublik(bCode, nextAllow) {
  const res = await rpcAdmin("admin_toggle_branch_public", {
    p_branch_code: bCode,
    p_allow_public_ip: Boolean(nextAllow)
  });
  if (res?.ok !== false) {
    setBox("modeMsg", `Mode ${bCode} diubah ke ${nextAllow ? "Mode Publik" : "Kunci IP Kantor"}.`, "ok");
    await muatCabang();
  } else {
    setBox("modeMsg", res?.pesan || "Gagal mengubah mode cabang.", "err");
  }
}

// ---------- MENU: JADWAL BULANAN ----------
function renderKuasToolbar(bCode) {
  const bar = $("kuasToolbar");
  if (!bar) return;
  const opts = getShiftOptionsByBranch(bCode);
  const kClass = code => {
    const up = code.toUpperCase();
    if (up === "OFF") return "k-off";
    if (up === "CUTI" || up === "CN") return "k-cuti";
    if (up === "M") return "k-m";
    if (up === "L") return "k-l";
    if (up === "A") return "k-alfa";
    return "";
  };
  bar.innerHTML = `<span class="kuas-label">Kuas Cepat:</span>
    <button type="button" class="kuas-btn kuas-normal ${kuasAktif === "LOCK" ? "active" : ""}" data-kuas="LOCK">Normal (Kunci)</button>
    ${opts.map(code => `<button type="button" class="kuas-btn ${kClass(code)} ${kuasAktif === code ? "active" : ""}" data-kuas="${escAttr(code)}">${escAttr(code)}</button>`).join("")}
    <button type="button" class="kuas-btn btn-log-edit-kuas" style="margin-left:auto" data-action="buka-log-edit">Riwayat Sesi</button>`;
}

function setKuasJadwal(code) {
  kuasAktif = code || "LOCK";
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  renderKuasToolbar(bCode);
  const wrap = $("wrapGridAdmin");
  if (wrap) wrap.classList.toggle("grid-paint-mode", kuasAktif !== "LOCK");
}

async function onFilterGridAdminChange() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const rawVal = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  const isLebaran = rawVal === "LEBARAN-2027";
  const ym = isLebaran ? "2027-03" : rawVal;

  if ($("gridAdminLogoBadge")) $("gridAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  renderKuasToolbar(bCode);

  gridAdminCache = await ambilGrid(bCode, ym);
  gridAdminCache.branch = bCode;
  gridAdminCache.ym = ym;
  gridAdminCache.isLebaran = isLebaran;

  if (isLebaran && Array.isArray(gridAdminCache.staff)) {
    gridAdminCache.staff = [...gridAdminCache.staff].sort((a, b) => {
      const oa = Number(a.lebaran_order ?? 999);
      const ob = Number(b.lebaran_order ?? 999);
      return oa !== ob ? oa - ob : String(a.full_name || "").localeCompare(String(b.full_name || ""));
    });
  }
    const btnDefault = document.querySelector('[data-action="isi-default-bulan"]');
  if (btnDefault) {
    const mapData = gridAdminCache.map || {};
    let adaJadwalTerisi = false;
    for (const sid of Object.keys(mapData)) {
      const rowMap = mapData[sid] || {};
      if (Object.values(rowMap).some(v => {
        const s = String(v || "").trim();
        return s !== "" && s !== "-";
      })) {
        adaJadwalTerisi = true;
        break;
      }
    }
    btnDefault.style.display = (!isLebaran && !adaJadwalTerisi) ? "inline-flex" : "none";
  }

  filterBarisJadwalAdmin();
  await muatLogHariIniDiJadwal();
}
function filterBarisJadwalAdmin() {
  if (!gridAdminCache) return;
  const q = ($("cariJadwalAdminInput")?.value || "").trim();
  const { h, body, count } = renderGridHtml(gridAdminCache, true, gridAdminCache.branch, q);
  const visibleDays = gridAdminCache.isLebaran ? Math.min(28, gridAdminCache.days) - 7 : gridAdminCache.days;
  const extraCols = (gridAdminCache.isLebaran || isSkjCode(gridAdminCache.branch)) ? 2 : 6;
  if ($("thGridAdmin")) $("thGridAdmin").innerHTML = h;
  if ($("tbGridAdmin")) $("tbGridAdmin").innerHTML = body || `<tr><td colspan="${visibleDays + extraCols}"><span class="pill">Nama staf "${escAttr(q)}" tidak ditemukan.</span></td></tr>`;
  if ($("infoFilterJadwalAdmin")) $("infoFilterJadwalAdmin").textContent = `${count} staf`;
}
async function simpanBatchJadwal(items, deskripsiAudit = "") {
  if (!items.length || isSavingGrid) return;
  isSavingGrid = true;
  try {
    const res = await rpcAdmin("admin_upsert_schedules", { p_items: items });
    if (res?.ok !== false) {
      catatAuditLogJadwal(gridAdminCache.branch, deskripsiAudit || `Update ${items.length} sel jadwal.`);
      await onFilterGridAdminChange();
    } else {
      tampilkanInfo(res?.pesan || "Gagal menyimpan perubahan jadwal.");
    }
  } finally {
    isSavingGrid = false;
  }
}
async function klikSel(staffId, workDate, oldCode) {
  if (kuasAktif === "LOCK") return;
  const newCode = kuasAktif;
  if (String(oldCode).toUpperCase() === String(newCode).toUpperCase()) return;
  const stObj = (gridAdminCache.staff || []).find(s => String(s.id) === String(staffId));
  await simpanBatchJadwal(
    [{ staff_id: staffId, work_date: workDate, shift_code: newCode }],
    `${stObj?.full_name || staffId} · ${workDate}: ${oldCode || "-"} -> ${newCode}`
  );
}

function mulaiDragSel(staffId, workDate, pillEl, e) {
  if (kuasAktif === "LOCK" || e.button !== 0) return;
  e.preventDefault();
  isDraggingKuas = true;
  pendingPaintMap = {};
  masukDragSel(staffId, workDate, pillEl);
}
function masukDragSel(staffId, workDate, pillEl) {
  if (!isDraggingKuas || kuasAktif === "LOCK") return;
  const key = `${staffId}|${workDate}`;
  pendingPaintMap[key] = { staff_id: staffId, work_date: workDate, shift_code: kuasAktif };
  if (pillEl) {
    pillEl.textContent = kuasAktif;
    pillEl.className = `pill ${getShiftPillClass(kuasAktif)} paint-pending`;
  }
}
function formatTglLogSingkat(ymd) {
  const [y, m, d] = String(ymd || "").split("-").map(Number);
  if (!y || !m || !d) return ymd || "-";
  const hari = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const bln = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const dt = new Date(y, m - 1, d);
  return `${hari[dt.getDay()]} ${String(d).padStart(2, "0")} ${bln[m - 1]} ${y}`;
}

document.addEventListener("mouseup", async () => {
  if (!isDraggingKuas) return;
  isDraggingKuas = false;
  const items = Object.values(pendingPaintMap);
  pendingPaintMap = {};
  if (items.length > 0) {
    const daftarDetail = items.map(it => {
      const stObj = (gridAdminCache.staff || []).find(s => String(s.id) === String(it.staff_id));
      const nama = stObj?.full_name || it.staff_id;
      const tglStr = formatTglLogSingkat(it.work_date);
      return `Edit ${it.shift_code} ${nama} ${tglStr}`;
    });
    const detailLog = daftarDetail.length <= 3
      ? daftarDetail.join(" | ")
      : `${daftarDetail.slice(0, 3).join(" | ")} (+${daftarDetail.length - 3} sel lainnya)`;

    await simpanBatchJadwal(items, detailLog);
  }
});

async function isiDefaultBulan() {
  const rawVal = $("blnAdminSelect")?.value || "";
  if (rawVal === "LEBARAN-2027") {
    return tampilkanInfo("Tombol Isi Default dinonaktifkan pada tampilan Jadwal Lebaran 2027 agar tidak menimpa jadwal reguler Maret 2027. Gunakan Kuas Cepat untuk mengedit.");
  }
  const bCode = gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
  const ym = gridAdminCache.ym || rawVal || BULAN_MULAI_DROPDOWN;
  if (!confirm(`Isi jadwal default sebulan untuk ${bCode} (${namaBulanYm(ym)})?`)) return;
  // ... (sisanya biarkan tetap sama)

  backupJadwalBulan = JSON.parse(JSON.stringify(gridAdminCache.map || {}));
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "inline-flex";

  const [y, m] = ym.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const items = [];

  (gridAdminCache.staff || []).forEach((s, idx) => {
    const defShift = bCode === "SKJ"
      ? (s.default_shift || "On")
      : (s.default_shift || (bCode === "MMBC-PDG" ? tentukanShiftDefaultPdg(s, idx) : "S1"));

    for (let d = 1; d <= days; d++) {
      const tgl = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const shiftVal = defShift;
      items.push({ staff_id: s.id, work_date: tgl, shift_code: shiftVal });
    }
  });

  await simpanBatchJadwal(items, `Isi default sebulan ${bCode} (${namaBulanYm(ym)}).`);
}
async function kembalikanJadwalSebelumnya() {
  if (!backupJadwalBulan) return;
  const items = [];
  Object.entries(backupJadwalBulan).forEach(([sid, rowMap]) => {
    Object.entries(rowMap || {}).forEach(([tgl, code]) => {
      items.push({ staff_id: sid, work_date: tgl, shift_code: code === "-" ? "" : code });
    });
  });
  backupJadwalBulan = null;
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "none";
  if (items.length) await simpanBatchJadwal(items, "Undo / kembalikan jadwal sebelum default.");
}

async function muatLogHariIniDiJadwal() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const tgl = tglWib();
  const ymNow = tgl.slice(0, 7);
  if ($("lblTglLogGrid")) $("lblTglLogGrid").textContent = `${CAPSUP_CABANG[bCode] || bCode} · ${tgl}`;
  const tb = $("tbLogHariIniGrid");
  if (!tb) return;
  tb.innerHTML = `<tr><td colspan="6"><span class="pill">Memuat log hari ini...</span></td></tr>`;

  try {
    const r = await api(`rpc/get_log_harian_publik`, {
      method: "POST",
      body: JSON.stringify({ p_branch_code: bCode, p_ym: ymNow })
    });
    if (!r.ok) {
      tb.innerHTML = `<tr><td colspan="6"><span class="pill p-off">Gagal memuat log (HTTP ${r.status}).</span></td></tr>`;
      return;
    }

    const raw = await r.json();
    const rows = (Array.isArray(raw) ? raw : []).filter(x =>
      String(x.tanggal || "").slice(0, 10) === tgl
    );

    if (!rows.length) {
      tb.innerHTML = `<tr><td colspan="6"><span class="pill">Belum ada absensi hari ini.</span></td></tr>`;
      return;
    }

    tb.innerHTML = rows.map((x, idx) => {
      const stRaw = bersihEmojiStatus(x.status_shift || "-");
      const stCls = /terlambat|telat|tlt/i.test(stRaw) ? "p-off" : "p-l";
      return `<tr>
        <td class="sticky-no">${idx + 1}</td>
        <td style="text-align:left;font-weight:600">${escAttr(x.nama_staf || "-")}</td>
        <td>${escAttr(fmtJamMenit(x.jam_masuk))}</td>
        <td>${escAttr(fmtJamMenit(x.jam_pulang))}</td>
        <td><span class="pill ${stCls}">${escAttr(stRaw)}</span></td>
        <td><span class="pill p-ket">${escAttr(x.lokasi || "-")}</span></td>
      </tr>`;
    }).join("");
  } catch {
    tb.innerHTML = `<tr><td colspan="6"><span class="pill p-off">Kesalahan jaringan saat memuat log.</span></td></tr>`;
  }
}

function bukaEditAbsen(kode, tgl, nama) {
  editTarget = { kode, tgl, nama };
  if ($("judulEditAbsen")) $("judulEditAbsen").textContent = `Edit Absensi · ${nama}`;
  if ($("infoEditAbsen")) $("infoEditAbsen").textContent = `${kode} · Tanggal ${tgl}`;
  if ($("wrapEditRehat")) $("wrapEditRehat").style.display = isSkjCode(rekapBulanCache.cabang) ? "block" : "none";
  if ($("editKeterangan")) $("editKeterangan").value = "";
  $("modalEditAbsen")?.classList.add("open");
}

function tutupEditAbsen() {
  editTarget = null;
  $("modalEditAbsen")?.classList.remove("open");
}

async function simpanEditAbsenAdmin() {
  if (!editTarget) return;
  const statusMode = $("editStatusPilihan")?.value || "tidak_terlambat";
  const ket = $("editKeterangan")?.value.trim() || "";
  const rehat = Number($("editRehatMenit")?.value || 0);

  const res = await rpcAdmin("admin_edit_absen", {
    p_staff_code: editTarget.kode,
    p_attendance_date: editTarget.tgl,
    p_status_mode: statusMode,
    p_admin_note: ket,
    p_break_minutes: rehat
  });
  if (res?.ok !== false) {
    tutupEditAbsen();
    await muatRekapAdmin();
    tampilkanInfo("Koreksi absensi berhasil disimpan.");
  } else {
    tampilkanInfo(res?.pesan || "Gagal menyimpan koreksi absensi.");
  }
}
async function muatRekapAdmin() {
  const selCab = $("fCabang");
  if (isAdminJadwalSkj() && selCab) {
    selCab.value = "SKJ";
    selCab.disabled = true;
  }
  const bCode = isAdminJadwalSkj() ? "SKJ" : (selCab?.value || "MMBC-BGR");
  const ym = $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN;
  const isSkj = isSkjCode(bCode);

  if ($("rekapAdminMsg")) $("rekapAdminMsg").style.display = "none";
  const res = await rpcAdmin("rpc_get_rekap_absensi", {
    p_branch_code: bCode,
    p_bulan: ym
  });

  if (!Array.isArray(res)) {
    setBox("rekapAdminMsg", res?.pesan || "Gagal memuat rekap absensi.", "err");
    return;
  }

  // Ambil pay_type & pay_rate khusus SKJ dari tabel staff Supabase
  const payMap = {};
  if (isSkj) {
    try {
      if (!Object.keys(mapCabang).length) await muatCabang();
      const bId = mapCabang[bCode]?.id || "";
      const rStaff = await api(`staff?select=staff_code,pay_type,pay_rate${bId ? `&branch_id=eq.${bId}` : ""}`);
      if (rStaff.ok) {
        const sRows = await rStaff.json();
        (Array.isArray(sRows) ? sRows : []).forEach(st => {
          payMap[normCode(st.staff_code)] = {
            pay_type: String(st.pay_type || "hourly").toLowerCase(),
            pay_rate: Number(st.pay_rate || 0)
          };
        });
      }
    } catch {}
  }

  const staffMap = {};
  const absenRows = [];

  res.forEach(row => {
    const kd = normCode(row.id_staf);
    const tgl = toYmd(row.tanggal);
    const jm = fmtJamMenit(row.jam_masuk);
    const jp = fmtJamMenit(row.jam_pulang);
    const rehat = Number(row.break_minutes || 0);
    const menit = hitungMenitKerja(jm === "-" ? "" : jm, jp === "-" ? "" : jp, rehat);
    const statusRaw = bersihEmojiStatus(row.status_shift || "-");
    const isHadir = isHadirSahRow(jm === "-" ? "" : jm, statusRaw, row.status_mode || "asli");

    if (!staffMap[kd]) {
      const pInfo = payMap[kd] || { pay_type: "hourly", pay_rate: 0 };
      staffMap[kd] = {
        kode: kd,
        nama: row.nama_staf || kd,
        hadir: 0,
        telat: 0,
        menit: 0,
        pay_type: pInfo.pay_type,
        pay_rate: pInfo.pay_rate
      };
    }
    if (isHadir) staffMap[kd].hadir += 1;
    if (/terlambat|telat|tlt/i.test(statusRaw) && row.status_mode !== "tidak_terlambat") {
      staffMap[kd].telat += 1;
    }
    staffMap[kd].menit += menit;

    absenRows.push({
      kode: kd,
      tgl,
      nama: row.nama_staf || "-",
      masuk: jm,
      pulang: jp,
      durasi: fmtDurasi(menit),
      status: statusRaw,
      ket: row.admin_note || row.keterangan || "-",
      oleh: row.updated_by || "-",
      foto: ambilFotoRow(row)
    });
  });

  rekapBulanCache = {
    cabang: bCode,
    ym,
    labelBln: namaBulanYm(ym),
    isSkj,
    staffSummary: Object.values(staffMap).sort((a, b) => a.nama.localeCompare(b.nama)),
    absenRows: absenRows.sort((a, b) => b.tgl.localeCompare(a.tgl) || a.nama.localeCompare(b.nama))
  };

  renderRekapBulanan();
}

const formatRM = n => `RM ${Number(n || 0).toFixed(2)}`;

function renderRekapBulanan() {
  const { isSkj, staffSummary = [], absenRows = [] } = rekapBulanCache || {};
  const q = ($("cariRekapInput")?.value || "").trim().toLowerCase();

  const sumList = q
    ? staffSummary.filter(s => String(s.nama || "").toLowerCase().includes(q))
    : staffSummary;
  const logList = q
    ? absenRows.filter(r => String(r.nama || "").toLowerCase().includes(q))
    : absenRows;

  // --- Tabel 1: Ringkasan staf Per Bulan ---
  const thSum = $("thRekapPerStaf");
  const tbSum = $("tbRekapPerStaf");
  if (thSum) {
    thSum.innerHTML = isSkj
      ? `<tr>
          <th class="sticky-no">No</th>
          <th class="sticky-n">Nama Staf</th>
          <th>Hadir</th>
          <th>Telat</th>
          <th>Total Jam</th>
          <th>Skema / Tarif</th>
          <th>Estimasi Upah</th>
        </tr>`
      : `<tr>
          <th class="sticky-no">No</th>
          <th class="sticky-n">Nama Staf</th>
          <th>Hadir</th>
          <th>Telat</th>
          <th>Total Jam</th>
        </tr>`;
  }

  if (tbSum) {
    if (!sumList.length) {
      tbSum.innerHTML = `<tr><td colspan="${isSkj ? 7 : 5}"><span class="pill p-s">Tidak ada data staf.</span></td></tr>`;
    } else {
      tbSum.innerHTML = sumList.map((s, idx) => {
        if (isSkj) {
          const isDaily = s.pay_type === "daily";
          const rate = Number(s.pay_rate || 0);
          const labelSkema = rate > 0 ? `RM ${rate} / ${isDaily ? "hari" : "jam"}` : "Belum diset";
          const upah = isDaily ? s.hadir * rate : (s.menit / 60) * rate;
          return `<tr>
            <td class="sticky-no">${idx + 1}</td>
            <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(s.nama)}</span></td>
            <td><span class="pill p-l">${s.hadir}</span></td>
            <td><span class="pill ${s.telat > 0 ? "p-off" : "p-s"}">${s.telat}</span></td>
            <td><span class="pill p-s">${fmtDurasi(s.menit)}</span></td>
            <td><span class="pill p-s">${escAttr(labelSkema)}</span></td>
            <td><span class="pill p-on">${formatRM(upah)}</span></td>
          </tr>`;
        }
        return `<tr>
          <td class="sticky-no">${idx + 1}</td>
          <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(s.nama)}</span></td>
          <td><span class="pill p-l">${s.hadir}</span></td>
          <td><span class="pill ${s.telat > 0 ? "p-off" : "p-s"}">${s.telat}</span></td>
          <td><span class="pill p-s">${fmtDurasi(s.menit)}</span></td>
        </tr>`;
      }).join("");
    }
  }

  // --- Tabel 2: Rekap absensi staf per bulan ---
  const tbAbs = $("tbSemuaAbsenBulan");
  if (tbAbs) {
    if (!logList.length) {
      tbAbs.innerHTML = `<tr><td colspan="11"><span class="pill p-s">Belum ada data absensi.</span></td></tr>`;
    } else {
      tbAbs.innerHTML = logList.map((r, idx) => {
        const stCls = /terlambat|telat|tlt/i.test(r.status) ? "p-off" : "p-on";
        return `<tr>
          <td class="sticky-no">${idx + 1}</td>
          <td><span class="pill p-ket-mono">${escAttr(r.tgl)}</span></td>
          <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(r.nama)}</span></td>
          <td>${escAttr(r.masuk)}</td>
          <td>${escAttr(r.pulang)}</td>
          <td><span class="pill p-s">${escAttr(r.durasi)}</span></td>
          <td><span class="pill ${stCls}">${escAttr(r.status)}</span></td>
          <td>${renderFotoAdminCell(r.foto, r.nama, r.tgl)}</td>
          <td style="text-align:left">${escAttr(r.ket)}</td>
          <td>${escAttr(r.oleh)}</td>
          <td><button type="button" class="btn btn-xs" data-edit-absen="1" data-kode="${escAttr(r.kode)}" data-tgl="${escAttr(r.tgl)}" data-nama="${escAttr(r.nama)}">Edit</button></td>
        </tr>`;
      }).join("");
    }
  }
  if ($("infoRingkasanBulan")) $("infoRingkasanBulan").textContent = `${rekapBulanCache.labelBln} · ${sumList.length} staf`;
  if ($("infoJumlahAbsenBulan")) $("infoJumlahAbsenBulan").textContent = `${logList.length} baris`;

  tbAbs?.querySelectorAll("img[data-foto-raw]").forEach(async img => {
    const raw = img.getAttribute("data-foto-raw");
    const url = await ambilSignedUrlFoto(raw, 3600);
    if (url) img.src = url;
  });
}
function exportExcelRekapBulanan() {
  const { cabang: bCode, ym, isSkj, staffSummary = [], absenRows = [] } = rekapBulanCache;
  if (!absenRows.length && !staffSummary.length) return tampilkanInfo("Tidak ada data rekap untuk di-export.");

  let ringkasanHtml = "";
  if (isSkj && staffSummary.length) {
    const sumXml = staffSummary.map((s, idx) => {
      const isDaily = s.pay_type === "daily";
      const rate = Number(s.pay_rate || 0);
      const labelSkema = rate > 0 ? `RM ${rate} / ${isDaily ? "hari" : "jam"}` : "Belum diset";
      const upah = isDaily ? s.hadir * rate : (s.menit / 60) * rate;
      return `<tr><td>${idx + 1}</td><td>${escExcel(s.nama)}</td><td>${s.hadir}</td><td>${s.telat}</td><td>${escExcel(fmtDurasi(s.menit))}</td><td>${escExcel(labelSkema)}</td><td>${upah.toFixed(2)}</td></tr>`;
    }).join("");
    ringkasanHtml = `<h3>Ringkasan Upah SKJ (${escExcel(ym)})</h3><table border="1">
      <thead><tr><th>No</th><th>Nama Staf</th><th>Hadir</th><th>Telat</th><th>Total Jam</th><th>Skema / Tarif</th><th>Estimasi Upah (RM)</th></tr></thead>
      <tbody>${sumXml}</tbody>
    </table><br/>`;
  }

  const rowsXml = absenRows.map(r =>
    `<tr><td>${escExcel(r.tgl)}</td><td>${escExcel(r.kode)}</td><td>${escExcel(r.nama)}</td><td>${escExcel(r.masuk)}</td><td>${escExcel(r.pulang)}</td><td>${escExcel(r.durasi)}</td><td>${escExcel(r.status)}</td><td>${escExcel(r.ket)}</td></tr>`
  ).join("");
  const html = `<html><head><meta charset="utf-8"></head><body>${ringkasanHtml}<table border="1">
    <thead><tr><th>Tanggal</th><th>Kode Staf</th><th>Nama Staf</th><th>Masuk</th><th>Pulang</th><th>Durasi</th><th>Status</th><th>Keterangan</th></tr></thead>
    <tbody>${rowsXml}</tbody>
  </table></body></html>`;
  const blob = new Blob([html], { type: "application/vnd.ms-excel" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Rekap_${bCode}_${ym}.xls`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function hapusEditAbsenAdmin() {
  if (!editTarget) return;
  const res = await rpcAdmin("admin_edit_absen", {
    p_staff_code: editTarget.kode,
    p_attendance_date: editTarget.tgl,
    p_status_mode: "asli",
    p_admin_note: "",
    p_break_minutes: 0
  });
  if (res?.ok !== false) {
    tutupEditAbsen();
    await muatRekapAdmin();
    tampilkanInfo("Koreksi absensi berhasil di-reset ke log asli.");
  } else {
    tampilkanInfo(res?.pesan || "Gagal reset koreksi absensi.");
  }
}
// ---------- MENU: RESET PASSWORD ----------
async function isiFormKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  if ($("aksesUserInput")) $("aksesUserInput").value = "";
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
  if ($("aksesMsg")) $("aksesMsg").style.display = "none";
  try {
    const r = await api(`app_users?select=username,role,branch_code&branch_code=eq.${bCode}&limit=1`);
    if (r.ok) {
      const rows = await r.json();
      if (rows?.[0]?.username && $("aksesUserInput")) $("aksesUserInput").value = rows[0].username;
    }
  } catch {}
}

async function simpanKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const u = $("aksesUserInput")?.value.trim();
  const p = $("aksesPassInput")?.value || "";
  if (!u) return setBox("aksesMsg", "Username wajib diisi.", "err");

  const res = await rpcAdmin("simpan_user_app", {
    p_username: u,
    p_password: p,
    p_role: "staff",
    p_branch_code: bCode
  });
  if (res?.ok !== false) {
    setBox("aksesMsg", `Kredensial ${bCode} (${u}) berhasil diperbarui.`, "ok");
    if ($("aksesPassInput")) $("aksesPassInput").value = "";
  } else {
    setBox("aksesMsg", res?.pesan || "Gagal menyimpan kredensial.", "err");
  }
}

async function buatQrCabang() {
  const bCode = $("qrCabang")?.value || "MMBC-BGR";
  if ($("qrAdminLogoBadge")) $("qrAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  const grid = $("qrGrid");
  const info = $("qrInfo");
  if (!grid) return;
  grid.innerHTML = `<span class="pill">Memuat QR staf...</span>`;
  if (!mapCabang[bCode]?.id) await muatCabang();
  const bId = mapCabang[bCode]?.id || "";
  try {
    const r = await api(`staff?select=staff_code,full_name&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=sort_order.asc,staff_code.asc`);
    const rows = r.ok ? await r.json() : [];
    if (info) info.textContent = `${rows.length} staf aktif (${bCode})`;
    if (!rows.length) {
      grid.innerHTML = `<span class="pill">Belum ada staf aktif di ${escAttr(bCode)}.</span>`;
      return;
    }
    const isSkj = isSkjCode(bCode);
    const namaCab = CAPSUP_CABANG[bCode] || bCode;
    const logoHtml = renderLogoMark(bCode, "sm");

    grid.innerHTML = rows.map(s => `
      <div class="qr-item idcard-item ${isSkj ? "idcard-skj" : "idcard-mmbc"}">
        <div class="idcard-header">
          <div class="idcard-logo">${logoHtml}</div>
          <div class="idcard-brand">
            <div class="idcard-company">${escAttr(namaCab)}</div>
            <div class="idcard-sub">KARTU ABSENSI QR</div>
          </div>
        </div>
        <div class="idcard-body">
          <div class="idcard-qr-wrap">
            <div id="qrBox-${escAttr(s.staff_code)}"></div>
          </div>
          <div class="idcard-name">${escAttr(s.full_name || "-")}</div>
          <div class="idcard-code">${escAttr(s.staff_code)}</div>
        </div>
        <div class="idcard-footer">Scan QR untuk Absen Masuk &amp; Pulang</div>
      </div>
    `).join("");

    rows.forEach(s => {
      const box = $(`qrBox-${s.staff_code}`);
      if (box && window.QRCode) {
        new QRCode(box, { text: s.staff_code, width: 128, height: 128 });
      }
    });
  } catch {
    grid.innerHTML = `<span class="pill">Gagal memuat QR staf.</span>`;
  }
}
// ---------- MENU: ALARM STORAGE ----------
async function muatStatusStorage() {
  const wrap = $("storageCardsWrap");
  const banner = $("storageAlarmBanner");
  if (wrap) wrap.innerHTML = `<span class="pill">Mengecek kapasitas Supabase...</span>`;
  if (banner) banner.style.display = "none";

  const res = await rpcAdmin("cek_kapasitas_supabase", {});
  if (!res || res.ok === false) {
    if (wrap) wrap.innerHTML = `<span class="pill p-off">${escAttr(res?.pesan || "Gagal membaca kapasitas storage.")}</span>`;
    return;
  }
  // Ambil nilai dengan dukungan berbagai format nama field dari RPC
  const dbBytes = Number(res.db_bytes ?? res.database_bytes ?? 0);
  const dbUsedMb = Number(res.db_size_mb ?? res.db_mb ?? res.database_mb ?? res.db_used_mb ?? (dbBytes ? dbBytes / 1048576 : 0));
  const dbLimitMb = Number(res.db_limit_mb ?? 500);
  const dbPct = Math.min(100, Math.round(Number(res.db_percent ?? res.db_pct ?? ((dbUsedMb / dbLimitMb) * 100))));
  const dbSisaMb = Math.max(0, dbLimitMb - dbUsedMb);

  const stBytes = Number(res.storage_bytes ?? res.bucket_bytes ?? 0);
  const stUsedMb = Number(res.storage_size_mb ?? res.storage_mb ?? res.bucket_mb ?? res.storage_used_mb ?? (stBytes ? stBytes / 1048576 : 0));
  const stLimitMb = Number(res.storage_limit_mb ?? 1024);
  const stPct = Math.min(100, Math.round(Number(res.storage_percent ?? res.storage_pct ?? ((stUsedMb / stLimitMb) * 100))));
  const stSisaMb = Math.max(0, stLimitMb - stUsedMb);
  const totalFile = Number(
  res.total_file ?? res.total_files ?? res.storage_files ?? res.file_count ?? res.jumlah_file ?? res.jumlah_foto ?? 0
);
  const warnaBar = pct => (pct >= 85 ? "#dc2626" : pct >= 65 ? "#f59e0b" : "#16a34a");
  const statusLabel = pct => (pct >= 85 ? "Kritis" : pct >= 65 ? "Waspada" : "Aman");
  const pillCls = pct => (pct >= 85 ? "p-alfa" : pct >= 65 ? "p-cuti" : "p-l");

  if (banner) {
    if (dbPct >= 80 || stPct >= 80) {
      setBox("storageAlarmBanner", `PERINGATAN: Kapasitas sudah mendekati batas! Database ${dbPct}% · Storage ${stPct}%. Segera bersihkan foto lama.`, "err");
    } else {
      setBox("storageAlarmBanner", `Status penyimpanan normal & aman. Database terpakai ${dbPct}% · Storage foto terpakai ${stPct}%.`, "ok");
    }
  }

  if (wrap) {
    wrap.innerHTML = `
      <div class="box" style="margin:0;padding:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <span style="font-weight:700;font-size:13.5px">Database PostgreSQL</span>
          <span class="pill ${pillCls(dbPct)}">${statusLabel(dbPct)}</span>
        </div>
        <div style="font-size:22px;font-weight:800;margin-bottom:8px">
          ${dbUsedMb.toFixed(2)} MB <span style="font-size:12px;color:#64748b;font-weight:600">/ ${dbLimitMb} MB (${dbPct}%)</span>
        </div>
        <div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-bottom:8px">
          <div style="height:100%;width:${Math.max(dbPct, dbUsedMb > 0 ? 2 : 0)}%;background:${warnaBar(dbPct)};border-radius:999px"></div>
        </div>
        <div style="font-size:12px;color:#475569;line-height:1.5">
          <div>Sisa kuota: <b>${dbSisaMb.toFixed(2)} MB</b> (${100 - dbPct}%)</div>
          <div>Menampung tabel absensi, jadwal, staf, dan log sistem.</div>
        </div>
      </div>

      <div class="box" style="margin:0;padding:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <span style="font-weight:700;font-size:13.5px">Storage Selfie (${escAttr(BUCKET)})</span>
          <span class="pill ${pillCls(stPct)}">${statusLabel(stPct)}</span>
        </div>
        <div style="font-size:22px;font-weight:800;margin-bottom:8px">
          ${stUsedMb.toFixed(2)} MB <span style="font-size:12px;color:#64748b;font-weight:600">/ ${stLimitMb} MB (${stPct}%)</span>
        </div>
        <div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-bottom:8px">
          <div style="height:100%;width:${Math.max(stPct, stUsedMb > 0 ? 2 : 0)}%;background:${warnaBar(stPct)};border-radius:999px"></div>
        </div>
        <div style="font-size:12px;color:#475569;line-height:1.5">
          <div>Sisa kuota: <b>${stSisaMb.toFixed(2)} MB</b> (${100 - stPct}%)</div>
          <div>Total foto tersimpan: <b>${totalFile.toLocaleString("id-ID")} file</b></div>
        </div>
      </div>
    `;
  }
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
function bindLogErrorEvents() {
  const card = $("admCard-LogError");
  if (card && !card.dataset.boundLogError) {
    card.dataset.boundLogError = "1";
    card.addEventListener("click", () => bukaMenuAdmin("LogError"));
  }
  const btnRef = $("btnRefreshLogError");
  if (btnRef && !btnRef.dataset.boundLogError) {
    btnRef.dataset.boundLogError = "1";
    btnRef.addEventListener("click", () => muatLogErrorAdmin());
  }
  const sel = $("filterTipeLogError");
  if (sel && !sel.dataset.boundLogError) {
    sel.dataset.boundLogError = "1";
    sel.addEventListener("change", () => muatLogErrorAdmin());
  }
   const formLoginAdmin = $("formLoginAdmin");
  if (formLoginAdmin && !formLoginAdmin.dataset.boundSubmit) {
    formLoginAdmin.dataset.boundSubmit = "1";
    let isSubmitting = false;
    formLoginAdmin.addEventListener("submit", async e => {
      e.preventDefault();
      // Jika submit dipicu dari klik tombol, biarkan handler click app.js yang jalan
      if (e.submitter && e.submitter.dataset.action === "submit-login-admin") return;
      if (isSubmitting) return;
      isSubmitting = true;
      try {
        if (typeof loginAdmin === "function") await loginAdmin();
      } finally {
        isSubmitting = false;
      }
    });
  }

  const formLoginCabang = $("formLoginCabang");
  if (formLoginCabang && !formLoginCabang.dataset.boundSubmit) {
    formLoginCabang.dataset.boundSubmit = "1";
    let isSubmittingCab = false;
    formLoginCabang.addEventListener("submit", e => {
      e.preventDefault();
      // Jika submit dipicu dari klik tombol, biarkan handler click app.js yang jalan
      if (e.submitter && e.submitter.dataset.action === "submit-login-cabang") return;
      if (isSubmittingCab) return;
      isSubmittingCab = true;
      const btn = formLoginCabang.querySelector('[data-action="submit-login-cabang"]');
      if (btn) btn.click();
      setTimeout(() => { isSubmittingCab = false; }, 1000);
    });
  }
}

document.addEventListener("DOMContentLoaded", bindLogErrorEvents);
