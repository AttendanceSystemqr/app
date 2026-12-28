function keAdmin() {
  if (isAdmin && adminSession?.username && adminSession?.password) {
    tampilkanPanelAdmin();
    return;
  }
  const saved = muatSesiAdminMemori();
  if (saved?.username && saved?.password) {
    isAdmin = true;
    adminSession = saved;
    tampilkanPanelAdmin();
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
  const u = ($("inUser").value || "").trim();
  const p = $("inPass").value || "";
  const errEl = $("loginErr");
  errEl.style.display = "none";

  if (!u || !p) {
    errEl.style.display = "block";
    errEl.textContent = "Username dan password wajib diisi.";
    return;
  }

  const data = await panggilRpcPublik("verifikasi_login_app", {
    p_username: u,
    p_password: p,
    p_scope: "admin"
  });

  if (data?.ok) {
    isAdmin = true;
    simpanSesiAdminMemori(data.username || u, p, data.role || "", data.branch_code || "");
    tutupLogin();
    perbaruiBadgeCabang();
    tampilkanPanelAdmin();
  } else {
    errEl.style.display = "block";
    errEl.textContent = data?.pesan || "Username atau password admin salah.";
  }
}

function terapkanHakAksesUiAdmin() {
  const penuh = punyaAksesPenuhAdmin();
  const infoEl = $("infoHakAksesAdmin");
  if (infoEl) {
    const uname = adminSession?.username || "admin";
    infoEl.textContent = penuh
      ? `Hak akses penuh (${uname})`
      : isAdminJadwalSkj()
        ? `Hak akses terbatas: Jadwal Kerja SKJ (${uname})`
        : `Hak akses terbatas: Jaringan & IP (${uname})`;
  }

  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => {
    const card = $(`admCard-${k}`);
    if (!card) return;
    const boleh = bolehAksesMenuAdmin(k);
    card.classList.toggle("locked-menu", !boleh);
    card.disabled = !boleh;
  });
}
function tampilkanPanelAdmin() {
  showScr("scrAdmin");
  terapkanHakAksesUiAdmin();
  kembaliKeMenuAdmin();
}
function kembaliKeMenuAdmin() {
  if ($("adminMenuHub")) $("adminMenuHub").style.display = "block";
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "none";
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => {
    $(`a-${k}`)?.classList.remove("active");
  });
}
async function bukaMenuAdmin(menuKey) {
  if (!bolehAksesMenuAdmin(menuKey)) {
    const pesan = isAdminJadwalSkj()
      ? "Akun ini hanya memiliki akses ke menu Jadwal Kerja SKJ."
      : "Akun ini hanya memiliki akses ke menu Jaringan & IP.";
    if (typeof kirimSystemAlert === "function") {
      kirimSystemAlert({
        event_type: "illegal_access",
        severity: "urgent",
        branch_code: getBranchAdmin() || null,
        staff_name: adminSession?.username || getPelakuEdit(),
        title: "Akses Ilegal Menu Admin",
        message: `User "${adminSession?.username || getPelakuEdit()}" mencoba membuka menu "${menuKey}" tanpa izin.`
      });
    }
    alert(pesan);
    return;
  }

  if ($("adminMenuHub")) $("adminMenuHub").style.display = "none";
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "block";

  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage", "LogError"].forEach(k => {
    $(`a-${k}`)?.classList.toggle("active", k === menuKey);
  });

  const meta = ADMIN_MENU_META[menuKey] || { title: menuKey, desc: "" };
  if ($("adminMenuBannerTitle")) $("adminMenuBannerTitle").textContent = meta.title;
  if ($("adminMenuBannerDesc")) $("adminMenuBannerDesc").textContent = meta.desc;

  if (menuKey === "Jaringan") {
    await muatCabang();
    await refreshIpTerdeteksi();
    await muatDaftarWifiCabang();
  } else if (menuKey === "Jadwal") {
    kuasAktif = "LOCK";
    const selCab = $("gridCabang");
    if (selCab) {
      if (isAdminJadwalSkj()) {
        selCab.value = "SKJ";
        selCab.disabled = true;
      } else {
        selCab.disabled = false;
      }
    }
    isiSelectBulan("blnAdminSelect", $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN);
    renderKuasToolbar();
    await onFilterGridAdminChange();
  } else if (menuKey === "Rekap") {
    isiSelectBulan("fBulanSelect", $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN);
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
async function togglePublik(bCode, nextAllowPublic) {
  const res = await rpcAdmin("admin_toggle_branch_public", {
    p_branch_code: bCode,
    p_allow_public_ip: Boolean(nextAllowPublic)
  });
  if (res?.ok === false) {
    return setBox("modeMsg", res.pesan || "Gagal mengubah mode jaringan.", "err");
  }
  setBox("modeMsg", `Mode ${bCode} berhasil diubah ke ${nextAllowPublic ? "Mode Publik" : "Kunci IP Kantor"}.`, "ok");
  await muatCabang();
}

async function muatDaftarWifiCabang() {
  try {
    if (!Object.keys(mapCabang).length) await muatCabang();
    const r = await api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&order=wifi_name.asc", { cache: "no-store" });
    const rows = r.ok ? await r.json() : [];
    daftarWifi = Array.isArray(rows) ? rows : [];

    const tb = $("tbDaftarWifi");
    if (tb) {
      tb.innerHTML = daftarWifi.length
        ? daftarWifi.map((w, idx) => {
            const bCode = kodeCabangDariId(w.branch_id) || "-";
            const aktif = w.is_active !== false;
            return `<tr>
              <td class="sticky-no">${idx + 1}</td>
              <td><span class="pill p-s">${escAttr(bCode)}</span></td>
              <td style="text-align:left;font-weight:600">${escAttr(w.wifi_name || "-")}</td>
              <td><span class="pill p-s">${escAttr(w.public_ip || "-")}</span></td>
              <td><span class="pill p-s">${aktif ? "Aktif" : "Nonaktif"}</span></td>
              <td>
                <div class="flex-row" style="justify-content:center">
                <button type="button" class="btn btn-xs btn-capsule-grad" data-set-wifi-ip="${escAttr(w.id)}">Set IP Ini</button>
                <button type="button" class="btn btn-xs" data-del-wifi="${escAttr(w.id)}" data-wifi-name="${escAttr(w.wifi_name || "")}">Hapus</button>                </div>
              </td>
            </tr>`;
          }).join("")
        : `<tr><td colspan="6"><span class="pill p-s">Belum ada Wi-Fi terdaftar.</span></td></tr>`;
    }
  } catch {
    if ($("tbDaftarWifi")) {
      $("tbDaftarWifi").innerHTML = `<tr><td colspan="6"><span class="pill p-s">Gagal memuat daftar Wi-Fi.</span></td></tr>`;
    }
  }
}
async function pakaiIpSekarangUntukWifi(wifiId) {
  if (!ipPublik) await ambilIp();
  if (!ipPublik) return setBox("wifiMsg", "IP publik belum terdeteksi. Klik Cek Ulang IP.", "err");
  const w = daftarWifi.find(x => String(x.id) === String(wifiId));
  const namaWifi = w?.wifi_name || "Wi-Fi ini";
  const ipLama = w?.public_ip || "-";
  if (!confirm(`Perbarui IP "${namaWifi}" dari ${ipLama} ke IP saat ini (${ipPublik})?`)) return;
  await updateIpWifiById(wifiId, ipPublik);
}
async function updateIpWifiById(wifiId, newIp) {
  const w = daftarWifi.find(x => String(x.id) === String(wifiId));
  if (!w) return setBox("wifiMsg", "Data Wi-Fi tidak ditemukan.", "err");

  const res = await rpcAdmin("admin_upsert_office_network", {
    p_id: w.id,
    p_branch_id: w.branch_id,
    p_wifi_name: w.wifi_name,
    p_public_ip: newIp,
    p_is_active: w.is_active !== false
  });
  if (res?.ok === false) return setBox("wifiMsg", res.pesan || "Gagal memperbarui IP Wi-Fi.", "err");
  setBox("wifiMsg", `IP Wi-Fi "${w.wifi_name}" berhasil diperbarui menjadi ${newIp}.`, "ok");
  await muatDaftarWifiCabang();
}

function toggleFormTambahWifi(forceState) {
  const box = $("formTambahWifiBox");
  if (!box) return;
  const show = typeof forceState === "boolean" ? forceState : box.style.display === "none";
  box.style.display = show ? "block" : "none";
  if (show && $("wifiIp") && !$("wifiIp").value && ipPublik) {
    $("wifiIp").value = ipPublik;
  }
}

async function pakaiIpSekarangKeForm() {
  if (!ipPublik) await ambilIp();
  if ($("wifiIp")) $("wifiIp").value = ipPublik || "";
}

async function simpanWifiBaru() {
  const bCode = $("tambahWifiCabang")?.value || "MMBC-BGR";
  const nama = ($("wifiNama")?.value || "").trim();
  const ip = ($("wifiIp")?.value || "").trim();
  if (!nama || !ip) return setBox("tambahWifiMsg", "Nama Wi-Fi dan Nomor IP wajib diisi.", "err");

  if (!mapCabang[bCode]?.id) await muatCabang();
  const branchId = mapCabang[bCode]?.id;
  if (!branchId) return setBox("tambahWifiMsg", `Branch ID untuk ${bCode} tidak ditemukan.`, "err");

  const res = await rpcAdmin("admin_upsert_office_network", {
    p_id: null,
    p_branch_id: branchId,
    p_wifi_name: nama,
    p_public_ip: ip,
    p_is_active: true
  });
  if (res?.ok === false) return setBox("tambahWifiMsg", res.pesan || "Gagal menambah Wi-Fi baru.", "err");

  setBox("tambahWifiMsg", `Wi-Fi "${nama}" (${ip}) berhasil ditambahkan.`, "ok");
  if ($("wifiNama")) $("wifiNama").value = "";
  if ($("wifiIp")) $("wifiIp").value = "";
  toggleFormTambahWifi(false);
  await muatDaftarWifiCabang();
}

async function hapusWifiItem(wifiId, nama) {
  if (!confirm(`Hapus Wi-Fi "${nama || wifiId}"?`)) return;
  const res = await rpcAdmin("admin_delete_office_network", {
    p_id: wifiId
  });
  if (res?.ok === false) return setBox("wifiMsg", res.pesan || "Gagal menghapus Wi-Fi.", "err");
  setBox("wifiMsg", `Wi-Fi "${nama}" berhasil dihapus.`, "ok");
  await muatDaftarWifiCabang();
}
function fmtTanggalLogIndo(ymd) {
  const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(ymd || "");
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const namaHari = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const dt = new Date(y, mo - 1, d);
  const hari = namaHari[dt.getDay()] || "";
  return `${hari} ${String(d).padStart(2, "0")}-${String(mo).padStart(2, "0")}-${y}`;
}
function catatAuditJadwal(teks) {
  try {
    const list = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]");
    list.unshift({ t: waktuWibSingkat(), u: getPelakuEdit(), m: teks });
    sessionStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(list.slice(0, 15)));
  } catch {}
  renderAuditLogJadwal();
}

function renderAuditLogJadwal() {
  const el = $("isiModalLogEdit") || $("logPerubahanJadwal");
  if (!el) return;
  let list = [];
  try { list = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]"); } catch {}
  if (!list.length) {
    el.innerHTML = `<div style="color:#64748b">Belum ada perubahan tercatat pada sesi ini.</div>`;
    return;
  }
  el.innerHTML = list.map(item =>
    `<div class="audit-item" style="padding:6px 0;border-bottom:1px solid #e2e8f0"><b>${escAttr(item.t)}</b><br><i>${escAttr(item.u)}</i>: ${escAttr(item.m)}</div>`
  ).join("");
}

function bukaModalLogEdit() {
  renderAuditLogJadwal();
  $("modalLogEditJadwal")?.classList.add("open");
}

function tutupModalLogEdit() {
  $("modalLogEditJadwal")?.classList.remove("open");
}

function filterBarisJadwalAdmin() {
  const input = $("cariJadwalAdminInput");
  const info = $("infoFilterJadwalAdmin");
  const q = (input?.value || "").trim().toLowerCase();
  const rows = document.querySelectorAll("#tbGridAdmin tr");
  let tampil = 0;

  rows.forEach(tr => {
    const namaEl = tr.querySelector(".sticky-n");
    if (!namaEl) {
      tr.style.display = q ? "none" : "";
      return;
    }
    const cocok = !q || namaEl.textContent.toLowerCase().includes(q);
    tr.style.display = cocok ? "" : "none";
    if (cocok) tampil++;
  });

  if (info) {
    info.textContent = q ? `Menampilkan ${tampil} staf` : "";
  }
}

document.addEventListener("input", e => {
  if (e.target?.id === "cariJadwalAdminInput") {
    filterBarisJadwalAdmin();
  }
});

async function muatLogHariIniDiJadwal() {
  const tb = $("tbLogHariIniGrid");
  const lblTgl = $("lblTglLogGrid");
  if (!tb) return;

  const bCode = $("gridCabang")?.value || gridAdminCache.branch || "MMBC-BGR";
  const tgl = tglWib();
  if (lblTgl) lblTgl.textContent = `${tgl} · ${bCode}`;

  tb.innerHTML = `<tr><td colspan="6"><span class="pill p-s">Memuat log hari ini...</span></td></tr>`;

  try {
    if (!mapCabang[bCode]?.id) await muatCabang();
    const bId = mapCabang[bCode]?.id || "";
    const [rkRes, stRes] = await Promise.all([
      api(`v_rekap_absensi?tanggal=eq.${tgl}&order=jam_masuk.desc&limit=200`, { cache: "no-store" }),
      api(`staff?select=staff_code,full_name${bId ? `&branch_id=eq.${bId}` : ""}`)
    ]);

    const allRows = rkRes.ok ? await rkRes.json() : [];
    const stRows = stRes.ok ? await stRes.json() : [];
    const validCodes = new Set((Array.isArray(stRows) ? stRows : []).map(s => normCode(s.staff_code)).filter(Boolean));
    const validNames = new Set((Array.isArray(stRows) ? stRows : []).map(s => normNamaStaf(s.full_name)).filter(Boolean));

    const rows = (Array.isArray(allRows) ? allRows : []).filter(x => {
      const kd = normCode(x.id_staf || x.staff_code);
      const nm = normNamaStaf(x.nama_staf || x.full_name);
      if (validCodes.size || validNames.size) {
        return (kd && validCodes.has(kd)) || (nm && validNames.has(nm));
      }
      return cocokCabang(x, bCode);
    });

    tb.innerHTML = rows.length
      ? rows.map((x, i) => `<tr>
          <td class="sticky-no">${i + 1}</td>
          <td style="text-align:left;font-weight:700">${escAttr(x.nama_staf || x.full_name || "-")}</td>
          <td>${escAttr(fmtJamMenit(x.jam_masuk))}</td>
          <td>${escAttr(fmtJamMenit(x.jam_pulang))}</td>
          <td><span class="pill p-s">${(() => { const st = bersihEmojiStatus(x.status_shift || x.status || "-"); return escAttr(/terlambat|telat|tlt/i.test(st) ? st + " ❌" : st); })()}</span></td>
          <td><span class="pill p-ket">${escAttr(x.lokasi || x.location_note || "-")}</span></td>
        </tr>`).join("")
      : `<tr><td colspan="6"><span class="pill p-s">Belum ada staf ${escAttr(bCode)} yang absen hari ini (${tgl}).</span></td></tr>`;
  } catch {
    tb.innerHTML = `<tr><td colspan="6"><span class="pill p-s">Gagal memuat log hari ini.</span></td></tr>`;
  }
}

function renderKuasToolbar() {
  const wrap = $("kuasToolbar");
  if (!wrap) return;
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const opts = getShiftOptionsByBranch(bCode);

  const btnCls = code => {
    const up = code.toUpperCase();
    if (up === "OFF" || up === "TLT") return "kuas-btn k-off";
    if (up === "A") return "kuas-btn k-alfa";
    if (up === "CUTI" || up === "CN") return "kuas-btn k-cuti";
    if (up === "M") return "kuas-btn k-m";
    if (up === "L") return "kuas-btn k-l";
    return "kuas-btn";
  };

  const isLocked = kuasAktif === "LOCK";
  wrap.innerHTML = `<span class="kuas-label">Kuas Cepat:</span>
    <button type="button" class="kuas-btn k-off ${isLocked ? "active" : ""}" data-kuas="LOCK">Terkunci</button>
    <button type="button" class="kuas-btn kuas-normal ${kuasAktif === "" ? "active" : ""}" data-kuas="">Mode Klik</button>` +
    opts.map(o => `<button type="button" class="${btnCls(o)} ${kuasAktif === o ? "active" : ""}" data-kuas="${escAttr(o)}">${escAttr(o)}</button>`).join("") +
    `<button type="button" class="btn btn-xs btn-log-edit-kuas" data-action="buka-log-edit">Log Edit</button>`;

  $("wrapGridAdmin")?.classList.toggle("grid-paint-mode", Boolean(kuasAktif && kuasAktif !== "LOCK"));
}

function setKuasJadwal(code) {
  kuasAktif = code === undefined ? "LOCK" : code;
  renderKuasToolbar();
}

async function onFilterGridAdminChange() {
  const bCode = isAdminJadwalSkj() ? "SKJ" : ($("gridCabang")?.value || "MMBC-BGR");
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if ($("gridAdminLogoBadge")) $("gridAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  renderKuasToolbar();

  const data = await ambilGrid(bCode, ym);
  gridAdminCache = { branch: bCode, ym, ...data };
  const { h, body } = renderGridHtml(data, true, bCode, "");
  if ($("thGridAdmin")) $("thGridAdmin").innerHTML = h;
  if ($("tbGridAdmin")) $("tbGridAdmin").innerHTML = body || `<tr><td colspan="${data.days + 5}"><span class="pill p-s">Belum ada staf aktif di cabang ${escAttr(bCode)}.</span></td></tr>`;

  filterBarisJadwalAdmin();
  await muatLogHariIniDiJadwal();
}

async function simpanSelJadwal(staffId, workDate, shiftCode) {
  const res = await rpcAdmin("admin_upsert_schedules", {
    p_items: [{
      staff_id: staffId,
      work_date: workDate,
      shift_code: shiftCode,
      updated_by: getPelakuEdit()
    }]
  });
  return res?.ok !== false;
}
function getNamaStafById(staffId) {
  const sid = normStaffId(staffId);
  const st = (gridAdminCache.staff || []).find(x => normStaffId(x.id) === sid);
  return st?.full_name || staffId;
}

async function klikSel(staffId, workDate, currentCode) {
  if (kuasAktif === "LOCK") {
    return alert("Jadwal sedang terkunci. Klik 'Mode Klik' atau pilih kuas untuk mengedit.");
  }
  if (kuasAktif) return;
  const bCode = gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
  const ym = gridAdminCache.ym || $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  const opts = getShiftOptionsByBranch(bCode);
  const idx = opts.findIndex(x => x.toUpperCase() === String(currentCode || "").toUpperCase());
  const next = opts[(idx + 1) % opts.length];
  const ok = await simpanSelJadwal(staffId, workDate, next);
  if (!ok) return alert("Gagal menyimpan perubahan jadwal.");
  const sid = normStaffId(staffId);
  const namaStaf = getNamaStafById(staffId);
  (gridAdminCache.map[sid] ||= {})[workDate] = next;
  catatAuditJadwal(`${namaStaf} · ${workDate} diubah ke ${next}`);
  if (typeof kirimNotifEditJadwalJikaAndriEsa === "function") {
    kirimNotifEditJadwalJikaAndriEsa({
      branch_code: bCode,
      ym,
      staff_name: namaStaf,
      work_date: workDate,
      old_code: currentCode,
      new_code: next
    });
  }
  await onFilterGridAdminChange();
}

function mulaiDragSel(staffId, workDate, pillEl, ev) {
  if (!kuasAktif || kuasAktif === "LOCK" || ev.button !== 0) return;
  ev.preventDefault();
  isDraggingKuas = true;
  pendingPaintMap = {};
  tandaiPaintSel(staffId, workDate, pillEl);
}

function masukDragSel(staffId, workDate, pillEl) {
  if (!isDraggingKuas || !kuasAktif || kuasAktif === "LOCK") return;
  tandaiPaintSel(staffId, workDate, pillEl);
}

function tandaiPaintSel(staffId, workDate, pillEl) {
  const key = `${staffId}|${workDate}`;
  pendingPaintMap[key] = {
    staff_id: staffId,
    work_date: workDate,
    shift_code: kuasAktif,
    updated_by: getPelakuEdit()
  };
  if (pillEl) {
    pillEl.textContent = kuasAktif;
    pillEl.className = `pill ${getShiftPillClass(kuasAktif)} paint-pending`;
  }
}
document.addEventListener("mouseup", async () => {
  if (!isDraggingKuas) return;
  isDraggingKuas = false;
  const items = Object.values(pendingPaintMap);
  pendingPaintMap = {};
  if (!items.length || isSavingGrid) return;

  isSavingGrid = true;
  try {
    const res = await rpcAdmin("admin_upsert_schedules", {
      p_items: items
    });
    if (res?.ok === false) {
      alert(res.pesan || "Gagal menyimpan perubahan kuas ke database.");
    } else {
      for (const it of items) {
        const sid = normStaffId(it.staff_id);
        (gridAdminCache.map[sid] ||= {})[it.work_date] = it.shift_code;
      }
      const detailLog = items.map(it => `${getNamaStafById(it.staff_id)} · ${fmtTanggalLogIndo(it.work_date)}`).join(", ");
      const detailRingkas = detailLog.length > 120 ? detailLog.slice(0, 120) + "..." : detailLog;
      const labelAksi = items.length === 1 ? "Edit" : `Edit ${items.length} sel`;
      catatAuditJadwal(`${labelAksi} -> ${items[0].shift_code} (${detailRingkas})`);
      if (typeof kirimNotifEditJadwalJikaAndriEsa === "function") {
        const bCode = gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
        const ym = gridAdminCache.ym || $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
        kirimNotifEditJadwalJikaAndriEsa({
          branch_code: bCode,
          ym,
          staff_name: items.length === 1 ? getNamaStafById(items[0].staff_id) : `${items.length} sel`,
          detail: `${labelAksi} -> ${items[0].shift_code} (${detailRingkas})`
        });
      }
      await onFilterGridAdminChange();
    }
  } finally {
    isSavingGrid = false;
  }
});
async function isiDefaultBulan() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if (!confirm(`Isi jadwal default sebulan penuh (${namaBulanYm(ym)}) untuk cabang ${bCode}?`)) return;

  const { y, m, days, staff, map } = gridAdminCache;
  if (!staff?.length) return alert("Tidak ada staf aktif untuk diisi.");

  backupJadwalBulan = { branch: bCode, ym, rows: [] };
  const payload = [];

  staff.forEach((s, idx) => {
    const sid = normStaffId(s.id);
    for (let d = 1; d <= days; d++) {
      const tgl = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const existing = (map[sid] || {})[tgl];
      if (existing && existing !== "-") {
        backupJadwalBulan.rows.push({ staff_id: s.id, work_date: tgl, shift_code: existing });
      }
      let defShift = "S1";
      if (bCode === "SKJ") defShift = "On";
      else if (bCode === "MMBC-PDG") defShift = tentukanShiftDefaultPdg(s, idx);
      payload.push({ staff_id: s.id, work_date: tgl, shift_code: defShift });
    }
  });

  const res = await rpcAdmin("admin_upsert_schedules", {
    p_items: payload
  });

  if (res?.ok === false) return alert(res.pesan || "Gagal mengisi jadwal default.");
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "inline-flex";
  catatAuditJadwal(`Isi default ${namaBulanYm(ym)} (${bCode})`);
  if (typeof kirimNotifEditJadwalJikaAndriEsa === "function") {
    kirimNotifEditJadwalJikaAndriEsa({
      branch_code: bCode,
      ym,
      detail: `Isi jadwal default sebulan penuh (${namaBulanYm(ym)})`
    });
  }
  await onFilterGridAdminChange();
}

async function kembalikanJadwalSebelumnya() {
  if (!backupJadwalBulan?.rows?.length) {
    return alert("Tidak ada data backup sebelumnya untuk dikembalikan.");
  }
  const bCode = backupJadwalBulan.branch || $("gridCabang")?.value || "MMBC-BGR";
  const ym = backupJadwalBulan.ym || $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  const res = await rpcAdmin("admin_upsert_schedules", {
    p_items: backupJadwalBulan.rows
  });
  if (res?.ok === false) return alert(res.pesan || "Gagal mengembalikan jadwal sebelumnya.");
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "none";
  if (typeof kirimNotifEditJadwalJikaAndriEsa === "function") {
    kirimNotifEditJadwalJikaAndriEsa({
      branch_code: bCode,
      ym,
      detail: `Undo / kembalikan jadwal sebelumnya (${namaBulanYm(ym)})`
    });
  }
  backupJadwalBulan = null;
  await onFilterGridAdminChange();
}
async function muatRekapAdmin() {
  const bCode = $("fCabang")?.value || "MMBC-BGR";
  const ym = $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN;
  const isSkj = isSkjCode(bCode);
  if ($("wrapTarifJam")) $("wrapTarifJam").style.display = isSkj ? "inline-flex" : "none";
  const tarif = Number($("tarifPerJam")?.value || 0);

  if (!mapCabang[bCode]?.id) await muatCabang();
  const bId = mapCabang[bCode]?.id || "";

  if ($("tbRekapPerStaf")) $("tbRekapPerStaf").innerHTML = `<tr><td colspan="6"><span class="pill p-s">Memuat rekap...</span></td></tr>`;
  if ($("tbSemuaAbsenBulan")) $("tbSemuaAbsenBulan").innerHTML = `<tr><td colspan="11"><span class="pill p-s">Memuat detail absensi...</span></td></tr>`;

  try {
    const [stRes, rkRes] = await Promise.all([
      api(`staff?select=id,staff_code,full_name,branch_id&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=staff_code.asc`),
      api(`rpc/rpc_get_rekap_absensi`, {
        method: "POST",
        body: JSON.stringify({
          p_username: adminSession?.username || "",
          p_password: adminSession?.password || "",
          p_branch_code: bCode,
          p_bulan: ym
        }),
        cache: "no-store"
      })
    ]);
    if (!rkRes.ok) {
      const errTxt = await rkRes.text();
      console.error("RPC rekap error:", errTxt);
      setBox("rekapAdminMsg", "Gagal memuat rekap: akses ditolak atau sesi admin tidak valid.", "err");
      return;
    }

    const stList = urutkanStafCabang(stRes.ok ? await stRes.json() : [], bCode);
    const rkAll = await rkRes.json();

    const validCodes = new Set(stList.map(s => normCode(s.staff_code)).filter(Boolean));
    const absenRows = (Array.isArray(rkAll) ? rkAll : []).filter(x => {
      const kd = normCode(x.id_staf || x.staff_code);
      return validCodes.size ? validCodes.has(kd) : cocokCabang(x, bCode);
    }).map(x => {
      const kd = normCode(x.id_staf || x.staff_code);
      const tg = toYmd(x.tanggal || x.attendance_date);
      const jm = fmtJamMenit(x.jam_masuk);
      const jp = fmtJamMenit(x.jam_pulang);
      const rehat = Number(x.rehat_menit ?? x.break_minutes ?? 0);
      const durasiMenit = hitungMenitKerja(jm === "-" ? "" : jm, jp === "-" ? "" : jp, rehat);
      const rawStatus = bersihEmojiStatus(x.status_shift || x.status || "-");
      const statusMode = x.status_mode || "asli";
      const statusTampil = statusMode === "tidak_terlambat" ? "Tidak Terlambat" : (statusMode === "hadir" ? "Hadir" : rawStatus);
      return {
        kode: kd,
        nama: x.nama_staf || x.full_name || "-",
        tanggal: tg,
        masuk: jm,
        pulang: jp,
        rehatMenit: rehat,
        durasiMenit,
        status: statusTampil,
        statusMode,
        keterangan: x.keterangan || x.admin_note || "-",
        diubahOleh: statusMode !== "asli" ? (x.updated_by || x.diubah_oleh || adminSession?.username || "Admin") : "-",
        foto: ambilFotoRow(x)
      };
    });

    const summaryMap = {};
    stList.forEach(s => {
      const kd = normCode(s.staff_code);
      summaryMap[kd] = { kode: kd, nama: s.full_name || kd, hadir: 0, telat: 0, totalMenit: 0 };
    });

    absenRows.forEach(r => {
      summaryMap[r.kode] ||= { kode: r.kode, nama: r.nama, hadir: 0, telat: 0, totalMenit: 0 };
      if (isHadirSahRow(r.masuk === "-" ? "" : r.masuk, r.status, r.statusMode)) summaryMap[r.kode].hadir += 1;
      if (/terlambat|telat/i.test(String(r.status || ""))) summaryMap[r.kode].telat += 1;
      summaryMap[r.kode].totalMenit += r.durasiMenit;
    });

    rekapBulanCache = {
      cabang: bCode,
      ym,
      labelBln: namaBulanYm(ym),
      isSkj,
      tarif,
      staffSummary: Object.values(summaryMap),
      absenRows
    };

    renderRekapBulanan();
  } catch {
    setBox("rekapAdminMsg", "Gagal memuat rekap bulanan.", "err");
  }
}
function renderRekapBulanan() {
  const q = ($("cariRekapInput")?.value || "").trim().toLowerCase();
  const { staffSummary, absenRows, isSkj, tarif, labelBln } = rekapBulanCache;
  const bolehEdit = typeof bolehEditRekapAbsen === "function" ? bolehEditRekapAbsen() : false;

  const filtSum = q ? staffSummary.filter(s => s.nama.toLowerCase().includes(q)) : staffSummary;

  let filtAbs;
  let infoLabelAbsen;
  if (q) {
    // Saat mencari nama staf: tampilkan seluruh 1 bulan penuh (30 hari)
    filtAbs = absenRows.filter(a => a.nama.toLowerCase().includes(q));
    infoLabelAbsen = `${filtAbs.length} data absen (1 bulan penuh)`;
  } else {
    // Saat tidak mencari: tampilkan 3 tanggal terakhir saja agar ringan
    const tglUnik = [...new Set(absenRows.map(a => a.tanggal).filter(Boolean))].sort().reverse();
    const tigaTglTerakhir = new Set(tglUnik.slice(0, 3));
    filtAbs = absenRows.filter(a => tigaTglTerakhir.has(a.tanggal));
    infoLabelAbsen = `Menampilkan ${filtAbs.length} data (3 hari terakhir dari total ${absenRows.length} data 1 bulan)`;
  }

  if ($("infoRingkasanBulan")) $("infoRingkasanBulan").textContent = `${labelBln} · ${filtSum.length} staf`;
  if ($("infoJumlahAbsenBulan")) $("infoJumlahAbsenBulan").textContent = infoLabelAbsen;

  if ($("thRekapPerStaf")) {
    $("thRekapPerStaf").innerHTML = `<tr><th class="sticky-no">No</th><th class="sticky-n">Nama Staf</th><th>Hadir</th><th>Terlambat</th><th>Total Jam Kerja</th>${isSkj ? `<th>Estimasi Gaji</th>` : ""}</tr>`;
  }
  if ($("tbRekapPerStaf")) {
    $("tbRekapPerStaf").innerHTML = filtSum.length
      ? filtSum.map((s, idx) => {
          const jamFloat = s.totalMenit / 60;
          return `<tr>
            <td class="sticky-no">${idx + 1}</td>
            <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(s.nama)}</span></td>
            <td><span class="pill p-s">${s.hadir} hr</span></td>
            <td><span class="pill p-s">${s.telat}x</span></td>
            <td><span class="pill p-s">${fmtDurasi(s.totalMenit)}</span></td>
            ${isSkj ? `<td><span class="pill p-s">${escAttr(rp(Math.round(jamFloat * tarif)))}</span></td>` : ""}
          </tr>`;
        }).join("")
      : `<tr><td colspan="${isSkj ? 6 : 5}"><span class="pill p-s">Tidak ada data staf.</span></td></tr>`;
  }
  const tblAbsen = $("tbSemuaAbsenBulan")?.closest("table");
  const thList = tblAbsen ? tblAbsen.querySelectorAll("thead th") : [];
  thList.forEach(th => {
    const label = th.textContent.trim().toLowerCase();
    if (label === "edit" || label === "diubah oleh") {
      th.style.display = bolehEdit ? "" : "none";
    }
  });

  if ($("tbSemuaAbsenBulan")) {
    const colSpan = bolehEdit ? 11 : 9;
    $("tbSemuaAbsenBulan").innerHTML = filtAbs.length
      ? filtAbs.map((a, idx) => `<tr>
          <td class="sticky-no">${idx + 1}</td>
          <td><span class="pill p-s">${escAttr(a.tanggal)}</span></td>
          <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(a.nama)}</span></td>
          <td>${escAttr(a.masuk)}</td>
          <td>${escAttr(a.pulang)}</td>
          <td><span class="pill p-s">${fmtDurasi(a.durasiMenit)}</span></td>
          <td><span class="pill p-s">${escAttr(a.status)}</span></td>
          <td>${escAttr(a.keterangan)}</td>
          ${bolehEdit ? `<td>${escAttr(a.diubahOleh)}</td>` : ""}
          <td>${renderFotoAdminCell(a.foto, a.nama, a.tanggal)}</td>
          ${bolehEdit ? `<td><button type="button" class="btn btn-xs" data-edit-absen="1" data-kode="${escAttr(a.kode)}" data-tgl="${escAttr(a.tanggal)}" data-nama="${escAttr(a.nama)}">Edit</button></td>` : ""}
        </tr>`).join("")
      : `<tr><td colspan="${colSpan}"><span class="pill p-s">Belum ada data absensi pada bulan ini.</span></td></tr>`;

    document.querySelectorAll("#tbSemuaAbsenBulan img[data-foto-raw]").forEach(async img => {
      const raw = img.getAttribute("data-foto-raw");
      const url = await ambilSignedUrlFoto(raw, 3600);
      if (!url) return;

      try {
        const parsed = new URL(url, window.location.origin);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          img.src = parsed.href;
        }
      } catch {}
    });
  }
}
function bukaEditAbsen(kode, tanggal, nama) {
  if (typeof bolehEditRekapAbsen === "function" && !bolehEditRekapAbsen()) {
    return tampilkanInfo("Akses ditolak: Hanya user rifai yang dapat mengedit Rekap Staf 1 Bulan.");
  }
  editTarget = { kode, tanggal, nama };
  const row = (rekapBulanCache.absenRows || []).find(
    a => normCode(a.kode) === normCode(kode) && a.tanggal === tanggal
  );
  if ($("judulEditAbsen")) $("judulEditAbsen").textContent = `Edit Absensi · ${nama}`;
  if ($("infoEditAbsen")) $("infoEditAbsen").textContent = `Kode: ${kode} · Tanggal: ${tanggal}`;
  if ($("editStatusPilihan")) $("editStatusPilihan").value = row?.statusMode || "tidak_terlambat";
  if ($("editKeterangan")) $("editKeterangan").value = row?.keterangan && row.keterangan !== "-" ? row.keterangan : "";
  if ($("wrapEditRehat")) $("wrapEditRehat").style.display = isSkjCode(rekapBulanCache.cabang) ? "block" : "none";
  if ($("editRehatMenit")) $("editRehatMenit").value = row?.rehatMenit ?? 0;
  $("modalEditAbsen")?.classList.add("open");
}

function tutupEditAbsen() {
  editTarget = null;
  $("modalEditAbsen")?.classList.remove("open");
}

async function simpanEditAbsenAdmin() {
  if (typeof bolehEditRekapAbsen === "function" && !bolehEditRekapAbsen()) {
    return setBox("rekapAdminMsg", "Akses ditolak: Hanya user rifai yang dapat menyimpan edit Rekap Staf 1 Bulan.", "err");
  }
  if (!editTarget) return;
  const statusMode = $("editStatusPilihan")?.value || "tidak_terlambat";
  const keterangan = ($("editKeterangan")?.value || "").trim() || "";
  const rehatMenit = Number($("editRehatMenit")?.value || 0);

  const res = await rpcAdmin("admin_edit_absen", {
    p_staff_code: editTarget.kode,
    p_attendance_date: editTarget.tanggal,
    p_status_mode: statusMode,
    p_admin_note: keterangan,
    p_break_minutes: rehatMenit
  });

  if (res?.ok === false) {
    return setBox("rekapAdminMsg", res.pesan || "Gagal menyimpan perubahan ke database.", "err");
  }

  setBox("rekapAdminMsg", `Perubahan absensi ${editTarget.nama} (${editTarget.tanggal}) berhasil disimpan ke database.`, "ok");
  tutupEditAbsen();
  await muatRekapAdmin();
}

async function hapusEditAbsenAdmin() {
  if (typeof bolehEditRekapAbsen === "function" && !bolehEditRekapAbsen()) {
    return setBox("rekapAdminMsg", "Akses ditolak: Hanya user rifai yang dapat mereset edit Rekap Staf 1 Bulan.", "err");
  }
  if (!editTarget) return;
  const res = await rpcAdmin("admin_edit_absen", {
    p_staff_code: editTarget.kode,
    p_attendance_date: editTarget.tanggal,
    p_status_mode: "asli",
    p_admin_note: "",
    p_break_minutes: 0
  });

  if (res?.ok === false) {
    return setBox("rekapAdminMsg", res.pesan || "Gagal mereset edit di database.", "err");
  }
  setBox("rekapAdminMsg", `Koreksi absensi ${editTarget.nama} (${editTarget.tanggal}) dikembalikan ke data asli.`, "ok");
  tutupEditAbsen();
  await muatRekapAdmin();
}

function exportExcelRekapBulanan() {
  const { cabang: bCode, labelBln, absenRows } = rekapBulanCache;
  if (!absenRows.length) return alert("Tidak ada data untuk di-export.");
  const html = `<table border="1">
    <thead><tr><th>No</th><th>Tanggal</th><th>Kode</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Durasi</th><th>Status</th><th>Keterangan</th></tr></thead>
    <tbody>${absenRows.map((a, i) => `<tr>
      <td>${i + 1}</td><td>${escExcel(a.tanggal)}</td><td>${escExcel(a.kode)}</td><td>${escExcel(a.nama)}</td>
      <td>${escExcel(a.masuk)}</td><td>${escExcel(a.pulang)}</td><td>${escExcel(fmtDurasi(a.durasiMenit))}</td>
      <td>${escExcel(a.status)}</td><td>${escExcel(a.keterangan)}</td>
    </tr>`).join("")}</tbody></table>`;
  const blob = new Blob([html], { type: "application/vnd.ms-excel" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Rekap_${bCode}_${labelBln.replace(/\s+/g, "_")}.xls`;
  a.click();
}

async function isiFormKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
  try {
    const r = await api(`app_users?select=username&branch_code=eq.${encodeURIComponent(bCode)}&limit=1`);
    const rows = r.ok ? await r.json() : [];
    if ($("aksesUserInput")) $("aksesUserInput").value = rows?.[0]?.username || "";
  } catch {}
}

async function simpanKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const u = ($("aksesUserInput")?.value || "").trim();
  const p = $("aksesPassInput")?.value || "";
  if (!u) return setBox("aksesMsg", "Username wajib diisi.", "err");

  const res = await rpcAdmin("simpan_user_app", {
    p_username: u,
    p_password: p,
    p_role: "branch",
    p_branch_code: bCode
  });
  if (res?.ok === false) return setBox("aksesMsg", res.pesan || "Gagal menyimpan kredensial.", "err");
  setBox("aksesMsg", `Kredensial cabang ${bCode} berhasil diperbarui.`, "ok");
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
}

async function buatQrCabang() {
  const bCode = $("qrCabang")?.value || "MMBC-BGR";
  if ($("qrAdminLogoBadge")) $("qrAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  if (!mapCabang[bCode]?.id) await muatCabang();
  const bId = mapCabang[bCode]?.id || "";
  const grid = $("qrGrid");
  if (grid) grid.innerHTML = `<span class="pill p-s">Memuat QR staf...</span>`;

  try {
    const r = await api(`staff?select=staff_code,full_name&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=staff_code.asc`);
    const st = urutkanStafCabang(r.ok ? await r.json() : [], bCode);
    if ($("qrInfo")) $("qrInfo").textContent = `Menampilkan ${st.length} QR Code aktif untuk cabang ${bCode}.`;
    if (!grid) return;

    grid.innerHTML = st.map((s, idx) => `
      <div class="qr-item">
        <div style="font-size:12px;font-weight:800;color:#0f172a">${escAttr(s.full_name || "-")}</div>
        <div id="qrCanvas-${idx}"></div>
        <div style="font-size:11px;font-family:Consolas,monospace;color:#475569">${escAttr(s.staff_code)}</div>
      </div>`).join("");

    st.forEach((s, idx) => {
      const box = $(`qrCanvas-${idx}`);
      if (box && window.QRCode) {
        new QRCode(box, { text: s.staff_code, width: 128, height: 128 });
      }
    });
  } catch {
    if (grid) grid.innerHTML = `<span class="pill p-s">Gagal memuat daftar staf untuk QR.</span>`;
  }
}

/* =========================================================
6. ALARM STORAGE SUPABASE (DATABASE 500 MB & SELFIE 1 GB)
   ========================================================= */
async function muatStatusStorage() {
  const banner = $("storageAlarmBanner");
  const wrap = $("storageCardsWrap");
  if (!wrap) return;

  if (banner) {
    banner.style.display = "block";
    banner.className = "box";
    banner.textContent = "Mengecek penggunaan storage selfie & database Supabase...";
  }
  wrap.innerHTML = "";

  const LIMIT_STORAGE_MB = 1024;
  const LIMIT_DB_MB = 500;

  try {
    const rpcRes = await rpcAdmin("cek_kapasitas_supabase", {});
    let storageUsedMb = 0;
    let totalFileSelfie = 0;
    let dbUsedMb = 0;
    let isEstimasi = false;

    if (rpcRes && rpcRes.ok !== false && typeof rpcRes.storage_mb === "number") {
      storageUsedMb = Number(rpcRes.storage_mb || 0);
      totalFileSelfie = Number(rpcRes.total_file || 0);
      dbUsedMb = Number(rpcRes.db_mb || 0);
    } else {
      isEstimasi = true;
      const rkRes = await api("attendance_logs?select=id", { cache: "no-store" });
      const logs = rkRes.ok ? await rkRes.json() : [];
      totalFileSelfie = Array.isArray(logs) ? logs.length : 0;
      storageUsedMb = Number(((totalFileSelfie * 85) / 1024).toFixed(2));
      dbUsedMb = Number((12 + (totalFileSelfie * 0.004)).toFixed(2));
    }

    const storagePct = Math.min(100, Number(((storageUsedMb / LIMIT_STORAGE_MB) * 100).toFixed(1)));
    const dbPct = Math.min(100, Number(((dbUsedMb / LIMIT_DB_MB) * 100).toFixed(1)));
    const sisaStorageMb = Math.max(0, Number((LIMIT_STORAGE_MB - storageUsedMb).toFixed(2)));
    const sisaDbMb = Math.max(0, Number((LIMIT_DB_MB - dbUsedMb).toFixed(2)));

    const maxPct = Math.max(storagePct, dbPct);
    const alarmColor = maxPct >= 85 ? "#dc2626" : (maxPct >= 65 ? "#d97706" : "#16a34a");

    if (banner) {
      banner.style.display = "block";
      if (maxPct >= 85) {
        banner.className = "box err";
        banner.textContent = `🚨 PERINGATAN KRITIS! Penggunaan storage sudah mencapai ${maxPct}%. Segera hapus foto selfie lama di Supabase Storage.`;
      } else if (maxPct >= 65) {
        banner.className = "box";
        banner.style.borderColor = "#f59e0b";
        banner.style.background = "#fffbeb";
        banner.style.color = "#92400e";
        banner.textContent = `⚠️ Waspada: Kapasitas sudah terpakai ${maxPct}%. Pertimbangkan pembersihan berkala bulan depan.`;
      } else {
        banner.className = "box ok";
        banner.textContent = `✅ Kapasitas aman (${maxPct}% terpakai). ${isEstimasi ? "Catatan: angka adalah estimasi dari jumlah log absensi." : "Data real-time langsung dari Supabase."}`;
      }
    }

    const renderBarCard = (judul, usedMb, limitMb, sisaMb, pct, extraText) => {
      const barCol = pct >= 85 ? "#b91c1c" : (pct >= 65 ? "#d97706" : "#1e40af");
      return `
       <div style="border:1px solid #e2e8f0;border-radius:10px;padding:16px;background:#ffffff">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong style="font-size:13.5px;color:#0f172a">${escAttr(judul)}</strong>
            <span class="pill p-s">${pct}%</span>
          </div>
          <div style="width:100%;height:12px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-bottom:10px">
            <div style="width:${pct}%;height:100%;background:${barCol};border-radius:999px;transition:width .35s ease"></div>
          </div>
          <div style="font-size:12px;color:#334155;line-height:1.6">
            <div>Terpakai: <b>${usedMb} MB</b> / ${limitMb} MB</div>
            <div>Sisa ruang: <b style="color:${alarmColor}">${sisaMb} MB</b></div>
            <div style="color:#64748b;font-size:11px;margin-top:4px">${escAttr(extraText)}</div>
          </div>
        </div>`;
    };

    wrap.innerHTML =
      renderBarCard(
        "📸 Storage Foto Selfie",
        storageUsedMb,
        LIMIT_STORAGE_MB,
        sisaStorageMb,
        storagePct,
        `Total data selfie: ${totalFileSelfie} file`
      ) +
      renderBarCard(
        "🗄️ Database Supabase",
        dbUsedMb,
        LIMIT_DB_MB,
        sisaDbMb,
        dbPct,
        `Termasuk tabel staff, jadwal & log absensi`
      );
  } catch (err) {
    if (banner) {
      banner.style.display = "block";
      banner.className = "box err";
      banner.textContent = "Gagal membaca status storage Supabase.";
    }
  }
}
async function muatLogErrorAdmin() {
  const tb = $("tbLogErrorAdmin");
  if (!tb) return;

  tb.innerHTML = `<tr><td colspan="7"><span class="pill p-s">Memuat log error...</span></td></tr>`;

  try {
    const tipe = $("filterTipeLogError")?.value || "";
    const filterQuery = tipe ? `&event_type=eq.${encodeURIComponent(tipe)}` : "";
    const r = await api(
      `system_alerts?select=created_at,event_type,severity,branch_code,staff_name,client_ip,title,message${filterQuery}&order=created_at.desc&limit=100`,
      { cache: "no-store" }
    );
    const rows = r.ok ? await r.json() : [];

    if (!Array.isArray(rows) || !rows.length) {
      tb.innerHTML = `<tr><td colspan="7"><span class="pill p-s">Belum ada log error tercatat.</span></td></tr>`;
      return;
    }

    const fmtWaktuWib = (iso) => {
      try {
        return new Date(iso).toLocaleString("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false
        });
      } catch {
        return iso || "-";
      }
    };

    tb.innerHTML = rows.map((x, idx) => `
      <tr>
        <td class="sticky-no">${idx + 1}</td>
        <td style="white-space:nowrap">${escAttr(fmtWaktuWib(x.created_at))}</td>
        <td><span class="pill p-s">${escAttr(x.event_type || "-")}</span></td>
        <td><span class="pill p-s">${escAttr(x.branch_code || "-")}</span></td>
        <td>${escAttr(x.staff_name || "-")}</td>
        <td style="text-align:left;font-weight:600">${escAttr(x.title || "-")}</td>
        <td style="text-align:left;white-space:normal;min-width:220px">${escAttr(x.message || "-")}${x.client_ip ? `<br><small style="color:#64748b">IP: ${escAttr(x.client_ip)}</small>` : ""}</td>
      </tr>
    `).join("");
  } catch {
    tb.innerHTML = `<tr><td colspan="7"><span class="pill p-s">Gagal memuat log error.</span></td></tr>`;
  }
}
function bindLogErrorEvents() {
  const card = $("admCard-LogError");
  if (card && !card.dataset.bound) {
    card.dataset.bound = "1";
    card.addEventListener("click", () => bukaMenuAdmin("LogError"));
  }
  const filter = $("filterTipeLogError");
  if (filter && !filter.dataset.bound) {
    filter.dataset.bound = "1";
    filter.addEventListener("change", () => muatLogErrorAdmin());
  }
  const btn = $("btnRefreshLogError");
  if (btn && !btn.dataset.bound) {
    btn.dataset.bound = "1";
    btn.addEventListener("click", () => muatLogErrorAdmin());
  }
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bindLogErrorEvents);
} else {
  bindLogErrorEvents();
}
