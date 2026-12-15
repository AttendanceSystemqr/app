function setTeksStatusMode(isStrict) {
  const label = isStrict ? "Kunci IP Kantor" : "Mode Publik";
  if ($("statusJaringanText")) $("statusJaringanText").textContent = label;
  if ($("statusModeJaringan")) $("statusModeJaringan").textContent = label;
}

function getModeSelectValue() {
  const el = $("modeJaringanSelect") || $("selectModeJaringan");
  return (el?.value || "strict").toLowerCase();
}

function setModeSelectValue(isStrict) {
  const val = isStrict ? "strict" : "public";
  if ($("modeJaringanSelect")) $("modeJaringanSelect").value = val;
  if ($("selectModeJaringan")) $("selectModeJaringan").value = val;
}

async function ambilIp() {
  try {
    const r = await fetch("https://api.ipify.org?format=json");
    if (r.ok) {
      const j = await r.json();
      ipPublik = (j.ip || "").trim();
    }
  } catch {}

  if (!ipPublik) {
    try {
      const r2 = await fetch("https://ifconfig.me/ip");
      if (r2.ok) ipPublik = (await r2.text()).trim();
    } catch {}
  }

  const teksIp = ipPublik || "Tidak terdeteksi";
  if ($("ipInfo")) $("ipInfo").textContent = teksIp;
  if ($("ipPublikText")) $("ipPublikText").textContent = teksIp;
  if ($("lblIpTerdeteksi")) $("lblIpTerdeteksi").textContent = teksIp;
  return ipPublik;
}

function getKuasLabel(val) {
  if (val === "") return "Hapus Isi (Kosong)";
  if (val === "OFF") return "OFF (Libur)";
  if (val === "CUTI") return "CUTI";
  if (val === "T") return "T (Telat)";
  if (val === "TLT") return "TLT (Terlambat)";
  return `Shift ${val}`;
}

function setKuasAktif(val) {
  kuasAktif = (kuasAktif === val && val !== "") ? "" : val;
  document.querySelectorAll(".kuas-btn").forEach(btn => {
    const kVal = btn.getAttribute("data-kuas") ?? "";
    btn.classList.toggle("active", kuasAktif !== "" && kVal === kuasAktif);
  });

  const infoEl = $("kuasStatusInfo");
  const gridWrap = $("wrapGridAdmin");
  if (kuasAktif !== "") {
    if (infoEl) {
      infoEl.innerHTML = `Kuas aktif: <b>${escAttr(getKuasLabel(kuasAktif))}</b> — klik atau seret (drag) sel tanggal pada tabel di bawah, lalu klik <b>Simpan Jadwal</b>.`;
    }
    if (gridWrap) gridWrap.classList.add("grid-paint-mode");
  } else {
    if (infoEl) {
      infoEl.textContent = "Mode normal: klik 1 sel untuk ganti shift, atau pilih kuas di samping untuk blok/seret banyak tanggal sekaligus.";
    }
    if (gridWrap) gridWrap.classList.remove("grid-paint-mode");
  }
}

function terapkanKuasKeSel(staffCode, ymd, pillEl, tdEl) {
  if (kuasAktif === "" && !pillEl && !tdEl) return;
  const val = kuasAktif;
  const sc = normCode(staffCode);
  const dt = normDate(ymd);
  pendingPaintMap[`${sc}_${dt}`] = val;

  if (gridAdminCache?.map) {
    if (!gridAdminCache.map[sc]) gridAdminCache.map[sc] = {};
    gridAdminCache.map[sc][dt] = val;
  }

  const targetPill = pillEl || tdEl?.querySelector(".pill");
  if (targetPill) {
    targetPill.textContent = val || "-";
    targetPill.className = "pill paint-pending" + (val ? " p-" + val.toLowerCase().replace(/[^a-z0-9]/g, "") : "");
  }
}

function flushPendingPaintToInputs() {
  const keys = Object.keys(pendingPaintMap);
  if (!keys.length) return;
  keys.forEach(k => {
    const val = pendingPaintMap[k];
    const inp = document.querySelector(`#tbGridAdmin input.g-cell[data-key="${CSS.escape(k)}"]`);
    if (inp) {
      inp.value = val;
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  pendingPaintMap = {};
}

document.addEventListener("pointerup", () => {
  if (isDraggingKuas) {
    isDraggingKuas = false;
    flushPendingPaintToInputs();
  }
});

function getNamaCabangById(branchId) {
  const entry = Object.entries(mapCabang || {}).find(([, id]) => String(id) === String(branchId));
  return entry ? entry[0] : "";
}

async function muatCabang() {
  let rows = [];
  const r1 = await api("branches?select=*&order=id.asc");
  if (r1.ok) {
    const data = await r1.json();
    if (Array.isArray(data)) rows = data;
  }

  mapCabang = {};
  rows.forEach(x => {
    const kd = normCode(x.branch_code || x.code || "");
    if (kd && x.id !== undefined) mapCabang[kd] = x.id;
  });

  const opts = rows.length
    ? rows.map(x => {
        const kd = normCode(x.branch_code || x.code || "");
        const nm = CAPSUP_CABANG[kd] || x.branch_name || x.name || kd;
        return `<option value="${escAttr(kd)}">${escAttr(nm)}</option>`;
      }).join("")
    : `<option value="MMBC-BGR">MMBC BOGOR</option><option value="MMBC-PDG">MMBC PADANG</option><option value="SKJ">SKJ-MALAYSIA</option>`;

  ["fCabang", "gCabang", "aksesCabangSelect", "qrCabangSelect"].forEach(id => {
    const el = $(id);
    if (el) el.innerHTML = opts;
  });

  if ($("aksesCabangSelect")) isiFormKredensialCabang();
  if ($("qrCabangSelect")) muatQrCabang();
}

function bukaLogin() {
  if (isAdmin && (adminSession || muatSesiAdminMemori())) return bukaPanelAdmin("Jaringan");
  if ($("inUser")) $("inUser").value = "";
  if ($("inPass")) $("inPass").value = "";
  if ($("loginErr")) $("loginErr").style.display = "none";
  resetPassInputs();
  if ($("modalLogin")) $("modalLogin").classList.add("open");
  setTimeout(() => { if ($("inUser")) $("inUser").focus(); }, 50);
}

const tutupLogin = () => {
  resetPassInputs();
  if ($("modalLogin")) $("modalLogin").classList.remove("open");
};

async function submitLogin() {
  const u = ($("inUser")?.value || "").trim();
  const p = $("inPass")?.value || "";
  const e = $("loginErr");
  if (e) e.style.display = "none";

  if (!u || !p) {
    if (e) {
      e.style.display = "block";
      e.textContent = "Username dan password wajib diisi.";
    }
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
    simpanSesiAdminMemori(data.username || u, p);
    perbaruiBadgeCabang();
    tutupLogin();
    bukaPanelAdmin("Jaringan");
  } else if (e) {
    e.style.display = "block";
    e.textContent = data?.pesan || "Username atau password admin salah.";
  }
}

async function logoutAdmin() {
  isAdmin = false;
  hapusSesiAdminMemori();
  kuasAktif = "";
  isDraggingKuas = false;
  pendingPaintMap = {};
  perbaruiBadgeCabang();
  await keBeranda();
}

function perbaruiBannerMenuAdmin(menuKey) {
  const meta = ADMIN_MENU_META[menuKey] || ADMIN_MENU_META.Jaringan;
  if ($("adminActiveTitle")) $("adminActiveTitle").textContent = meta.title;
  if ($("adminActiveDesc")) $("adminActiveDesc").textContent = meta.desc;
}

function bukaPanelAdmin(menuKey = "Jaringan") {
  if (!isAdmin || !(adminSession || muatSesiAdminMemori())) {
    isAdmin = false;
    return bukaLogin();
  }
  showScr("scrAdmin");
  const validMenu = ADMIN_MENU_META[menuKey] ? menuKey : "Jaringan";
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr"].forEach(k => {
    const panel = $("ap-" + k);
    const card = $("amc-" + k);
    if (panel) panel.classList.toggle("active", k === validMenu);
    if (card) card.classList.toggle("active", k === validMenu);
  });
  perbaruiBannerMenuAdmin(validMenu);

  if (validMenu === "Jaringan") muatWifi();
  if (validMenu === "Jadwal") muatGridAdmin();
  if (validMenu === "Rekap") muatRekapAdmin();
  if (validMenu === "Akses") isiFormKredensialCabang();
  if (validMenu === "Qr") muatQrCabang();
}

const tabAdmin = t => bukaPanelAdmin(t);

async function muatWifi() {
  if (!ipPublik) await ambilIp();
  if (!Object.keys(mapCabang || {}).length) await muatCabang();

  const [rNet, rWifi] = await Promise.all([
    api("network_settings?select=id,require_office_ip&limit=1"),
    api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&order=id.asc")
  ]);

  if (rNet.ok) {
    const netRows = await rNet.json();
    const net = Array.isArray(netRows) ? netRows[0] : null;
    if (net) {
      const isStrict = Boolean(net.require_office_ip);
      setModeSelectValue(isStrict);
      setTeksStatusMode(isStrict);
    }
  }

  const wifiRows = rWifi.ok ? await rWifi.json() : [];
  daftarWifi = Array.isArray(wifiRows) ? wifiRows : [];
  renderWifiSelect();

  if ($("tbWifi")) {
    $("tbWifi").innerHTML = daftarWifi.map(w => {
      const kd = getNamaCabangById(w.branch_id);
      const namaLabel = kd ? `[${kd}] ${w.wifi_name || "Wi-Fi"}` : (w.wifi_name || "-");
      return `<tr>
        <td>${escAttr(namaLabel)}</td>
        <td><code>${escAttr(w.public_ip || "-")}</code></td>
        <td><span class="pill ${w.is_active ? "p-on" : "p-off"}">${w.is_active ? "Aktif" : "Nonaktif"}</span></td>
        <td>
          <button type="button" class="btn btn-xs btn-m" onclick="toggleWifi('${escAttr(w.id)}',${!w.is_active})">${w.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
          <button type="button" class="btn btn-xs btn-a" onclick="hapusWifi('${escAttr(w.id)}')">Hapus</button>
        </td>
      </tr>`;
    }).join("") || `<tr><td colspan="4">Belum ada data Wi-Fi.</td></tr>`;
  }
}

function renderWifiSelect() {
  const sel = $("wifiPilihSelect");
  if (!sel) return;
  if (!daftarWifi.length) {
    sel.innerHTML = `<option value="">-- Belum ada Wi-Fi terdaftar --</option>`;
    if ($("wifiEditIpInput")) $("wifiEditIpInput").value = "";
    return;
  }
  sel.innerHTML = daftarWifi.map(w => {
    const kd = getNamaCabangById(w.branch_id);
    const prefix = kd ? `[${kd}] ` : "";
    return `<option value="${escAttr(w.id)}">${escAttr(prefix + (w.wifi_name || "Wi-Fi"))} (${escAttr(w.public_ip || "-")}) ${w.is_active ? "[Aktif]" : "[Nonaktif]"}</option>`;
  }).join("");
  isiInputWifiTerpilih();
}

function isiInputWifiTerpilih() {
  const idVal = $("wifiPilihSelect")?.value || "";
  const w = daftarWifi.find(x => String(x.id) === String(idVal));
  if (w && $("wifiEditIpInput")) $("wifiEditIpInput").value = w.public_ip || "";
}

function pakaiIpTerdeteksiKeEdit() {
  if (!ipPublik) return alert("IP publik belum terdeteksi.");
  if ($("wifiEditIpInput")) $("wifiEditIpInput").value = ipPublik;
}

async function updateIpWifiTerpilih() {
  const idVal = $("wifiPilihSelect")?.value || "";
  const ipBaru = ($("wifiEditIpInput")?.value || "").trim();
  const w = daftarWifi.find(x => String(x.id) === String(idVal));
  if (!idVal || !w) return alert("Pilih Wi-Fi terlebih dahulu.");
  if (!ipBaru) return alert("Masukkan IP publik baru.");

  const res = await rpcAdmin("admin_upsert_office_network", {
    p_id: w.id,
    p_branch_id: w.branch_id || null,
    p_wifi_name: w.wifi_name || null,
    p_public_ip: ipBaru,
    p_is_active: w.is_active !== false
  });
  if (!res?.ok) return alert(res?.pesan || "Gagal memperbarui IP Wi-Fi.");
  setBox("wifiMsg", `IP Wi-Fi "${w.wifi_name}" berhasil diperbarui menjadi ${ipBaru}.`, "ok");
  await muatWifi();
}

async function simpanModeJaringan() {
  const modeVal = getModeSelectValue();
  const isStrict = modeVal === "strict" || modeVal === "kantor";

  const res = await rpcAdmin("admin_set_network_mode", { p_require_office_ip: isStrict });
  if (!res?.ok) {
    return alert(res?.pesan || "Gagal menyimpan mode jaringan. Pastikan fungsi RPC admin_set_network_mode tersedia di Supabase.");
  }

  setTeksStatusMode(isStrict);
  setBox("wifiMsg", isStrict ? "Mode Kunci IP Kantor aktif." : "Mode Publik aktif.", "ok");
  await muatWifi();
}

async function tambahWifi() {
  const bCode = normCode($("gCabang")?.value || "MMBC-BGR");
  let branchId = mapCabang[bCode] || null;
  if (!branchId) {
    const r = await api("branches?select=*&limit=20");
    const rows = r.ok ? await r.json() : [];
    const found = (rows || []).find(x => normCode(x.branch_code || x.code || "") === bCode);
    branchId = found?.id || null;
  }
  const label = ($("wifiLabel")?.value || "").trim();
  const ip = ($("wifiIp")?.value || "").trim();
  if (!branchId || !label || !ip) return alert("Lengkapi cabang, label, dan IP Wi-Fi.");

  const res = await rpcAdmin("admin_upsert_office_network", {
    p_id: null,
    p_branch_id: branchId,
    p_wifi_name: label,
    p_public_ip: ip,
    p_is_active: true
  });
  if (!res?.ok) return alert(res?.pesan || "Gagal menambah Wi-Fi.");
  if ($("wifiLabel")) $("wifiLabel").value = "";
  if ($("wifiIp")) $("wifiIp").value = "";
  setBox("wifiMsg", "Wi-Fi berhasil ditambahkan.", "ok");
  await muatWifi();
}

async function toggleWifi(id, aktif) {
  const w = daftarWifi.find(x => String(x.id) === String(id));
  const res = await rpcAdmin("admin_upsert_office_network", {
    p_id: id,
    p_branch_id: w?.branch_id || null,
    p_wifi_name: w?.wifi_name || null,
    p_public_ip: w?.public_ip || null,
    p_is_active: Boolean(aktif)
  });
  if (!res?.ok) return alert(res?.pesan || "Gagal mengubah status Wi-Fi.");
  await muatWifi();
}

async function hapusWifi(id) {
  if (!confirm("Hapus IP Wi-Fi ini?")) return;
  const res = await rpcAdmin("admin_delete_office_network", { p_id: id });
  if (!res?.ok) return alert(res?.pesan || "Gagal menghapus Wi-Fi.");
  await muatWifi();
}

async function ambilGrid(bCode, ym) {
  const [y, m] = ym.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const sDate = `${ym}-01`;
  const eDate = `${ym}-${String(days).padStart(2, "0")}`;

  const rSt = await api("staff?is_active=eq.true&select=id,staff_code,full_name,branch_id&order=staff_code.asc");
  let staff = (rSt.ok ? await rSt.json() : []).filter(s => cocokCabang({ id_staf: s.staff_code, cabang: s.branch_id }, bCode));

  if (normCode(bCode) === "MMBC-PDG") {
    staff = [...staff].sort((a, b) => {
      const idxA = staff.indexOf(a), idxB = staff.indexOf(b);
      const sA = tentukanShiftDefaultPdg(a, idxA) === "S2" ? 1 : 0;
      const sB = tentukanShiftDefaultPdg(b, idxB) === "S2" ? 1 : 0;
      return sA !== sB ? sA - sB : idxA - idxB;
    });
  }

  const rSh = await api(`shift_schedules?schedule_date=gte.${sDate}&schedule_date=lte.${eDate}&select=staff_code,schedule_date,shift_code`);
  const shRows = rSh.ok ? await rSh.json() : [];
  const map = {};
  shRows.forEach(x => {
    map[`${normCode(x.staff_code)}_${normDate(x.schedule_date)}`] = (x.shift_code || "").trim().toUpperCase();
  });

  const rAb = await api(`attendance_logs?attendance_date=gte.${sDate}&attendance_date=lte.${eDate}&select=staff_code,attendance_date,is_late,status`);
  const abRows = rAb.ok ? await rAb.json() : [];
  const telat = {};
  abRows.forEach(x => {
    if (x.is_late || String(x.status || "").toLowerCase().includes("telat")) {
      telat[`${normCode(x.staff_code)}_${normDate(x.attendance_date)}`] = true;
    }
  });

  return { y, m, days, staff, map, telat };
}

function renderGridHtml(d, editable, bCode = "") {
  const { y, m, days, staff, map, telat } = d;
  const today = tglWib();
  const isPdg = normCode(bCode) === "MMBC-PDG";

  let h1 = `<th rowspan="2" class="sticky-n">Nama</th>`;
  let h2 = ``;
  for (let day = 1; day <= days; day++) {
    const dt = new Date(y, m - 1, day);
    const dow = dt.getDay();
    const ymd = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const cls = [ymd === today ? "th-today" : ((dow === 0 || dow === 6) ? "th-wknd" : ""), dow === 1 ? "wk-sep" : ""].filter(Boolean).join(" ");
    h1 += `<th class="${cls}">${HARI_ID[dow]}</th>`;
    h2 += `<th class="${cls}">${day}</th>`;
  }

  const body = staff.map((s, sIdx) => {
    const sc = normCode(s.staff_code);
    const defShift = isPdg ? tentukanShiftDefaultPdg(s, sIdx) : "";
    const isEndGrp = isAkhirGrupJadwal(s, sIdx, staff.length, bCode);
    const rowCls = isEndGrp ? ` class="grp-sep"` : ``;

    let tds = `<td class="sticky-n">${escAttr(s.full_name || sc)}</td>`;
    for (let day = 1; day <= days; day++) {
      const ymd = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const k = `${sc}_${ymd}`;
      const dow = new Date(y, m - 1, day).getDay();
      const wkCls = dow === 1 ? " wk-sep" : "";

      let v = map[k] || "";
      if (!v && telat[k]) v = "T";
      if (!v && isPdg) {
        const d0 = new Date(y, m - 1, day).getDay();
        v = (d0 === 0 || d0 === 6) ? "OFF" : defShift;
      }

      const pCls = v ? " p-" + v.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
      if (!editable) {
        tds += `<td class="${wkCls.trim()}"><span class="pill${pCls}">${escAttr(v || "-")}</span></td>`;
      } else {
        tds += `<td class="grid-cell-td${wkCls}" data-sc="${escAttr(sc)}" data-ymd="${escAttr(ymd)}"><span class="pill${pCls}" style="cursor:pointer">${escAttr(v || "-")}</span><input type="hidden" class="g-cell" data-sc="${escAttr(sc)}" data-ymd="${escAttr(ymd)}" data-key="${escAttr(k)}" value="${escAttr(v)}" /></td>`;
      }
    }
    return `<tr${rowCls}>${tds}</tr>`;
  }).join("") || `<tr><td colspan="${days + 1}">Belum ada staf aktif.</td></tr>`;

  return { h: `<tr>${h1}</tr><tr>${h2}</tr>`, body };
}

function bindGridAdminEvents() {
  const tb = $("tbGridAdmin");
  if (!tb) return;

  tb.querySelectorAll("td.grid-cell-td").forEach(td => {
    const sc = td.getAttribute("data-sc") || "";
    const ymd = td.getAttribute("data-ymd") || "";
    const pill = td.querySelector(".pill");
    const inp = td.querySelector("input.g-cell");

    td.onpointerdown = (e) => {
      if (kuasAktif !== "") {
        e.preventDefault();
        isDraggingKuas = true;
        terapkanKuasKeSel(sc, ymd, pill, td);
        if (inp) {
          inp.value = kuasAktif;
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    };

    td.onpointerenter = () => {
      if (isDraggingKuas && kuasAktif !== "") {
        terapkanKuasKeSel(sc, ymd, pill, td);
        if (inp) {
          inp.value = kuasAktif;
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    };

    if (pill) {
      pill.onclick = () => {
        if (kuasAktif !== "") {
          terapkanKuasKeSel(sc, ymd, pill, td);
          if (inp) {
            inp.value = kuasAktif;
            inp.dispatchEvent(new Event("change", { bubbles: true }));
          }
          return;
        }
        const order = ["", "S1", "S2", "M", "OFF", "CUTI", "T", "TLT"];
        const cur = (inp?.value || "").trim().toUpperCase();
        const nxt = order[(order.indexOf(cur) + 1) % order.length];
        if (inp) {
          inp.value = nxt;
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        }
        pill.textContent = nxt || "-";
        pill.className = "pill" + (nxt ? " p-" + nxt.toLowerCase().replace(/[^a-z0-9]/g, "") : "");
        if (gridAdminCache?.map) {
          if (!gridAdminCache.map[sc]) gridAdminCache.map[sc] = {};
          gridAdminCache.map[sc][ymd] = nxt;
        }
      };
    }
  });
}

async function muatGridAdmin() {
  const b = $("gCabang")?.value || "MMBC-BGR";
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  isiSelectBulan("blnAdminSelect", ym);
  if ($("gridAdminCabangLogo")) $("gridAdminCabangLogo").innerHTML = renderBranchLogoBadge(b);

  pendingPaintMap = {};
  isDraggingKuas = false;
  const d = await ambilGrid(b, ym);
  gridAdminCache = { branch: b, ym, ...d };
  const { h, body } = renderGridHtml(d, true, b);
  if ($("thGridAdmin")) $("thGridAdmin").innerHTML = h;
  if ($("tbGridAdmin")) $("tbGridAdmin").innerHTML = body;
  bindGridAdminEvents();
}

function isiDefaultJadwalBulan() {
  const { branch, ym, days, staff, map } = gridAdminCache;
  if (!staff.length) return alert("Muat jadwal terlebih dahulu.");
  backupJadwalBulan = { branch, ym, map: JSON.parse(JSON.stringify(map || {})) };

  const [y, m] = ym.split("-").map(Number);
  const isSkj = isSkjCode(branch);
  const isPdg = normCode(branch) === "MMBC-PDG";

  staff.forEach((s, sIdx) => {
    const sc = normCode(s.staff_code);
    const defPdg = isPdg ? tentukanShiftDefaultPdg(s, sIdx) : "S1";
    for (let day = 1; day <= days; day++) {
      const ymd = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const k = `${sc}_${ymd}`;
      const dow = new Date(y, m - 1, day).getDay();

      let val = "";
      if (isSkj) val = dow === 0 ? "OFF" : "S1";
      else if (isPdg) val = (dow === 0 || dow === 6) ? "OFF" : defPdg;
      else val = dow === 0 ? "OFF" : "S1";

      map[k] = val;
      const inp = document.querySelector(`#tbGridAdmin input.g-cell[data-key="${CSS.escape(k)}"]`);
      if (inp) {
        inp.value = val;
        const pill = inp.parentElement?.querySelector(".pill");
        if (pill) {
          pill.textContent = val || "-";
          pill.className = "pill" + (val ? " p-" + val.toLowerCase().replace(/[^a-z0-9]/g, "") : "");
        }
      }
    }
  });
  setBox("gridMsg", `Default jadwal ${namaBulanYm(ym)} terisi. Klik Simpan Jadwal.`, "ok");
}

function undoDefaultJadwalBulan() {
  if (!backupJadwalBulan) return alert("Belum ada perubahan isi default.");
  const { branch, ym, map } = backupJadwalBulan;
  if (branch !== gridAdminCache.branch || ym !== gridAdminCache.ym) return alert("Bulan/cabang berbeda.");

  gridAdminCache.map = JSON.parse(JSON.stringify(map));
  const { body } = renderGridHtml(gridAdminCache, true, branch);
  if ($("tbGridAdmin")) $("tbGridAdmin").innerHTML = body;
  bindGridAdminEvents();
  backupJadwalBulan = null;
  setBox("gridMsg", "Perubahan isi default dibatalkan.", "ok");
}

async function simpanGridAdmin() {
  if (isSavingGrid) return;
  flushPendingPaintToInputs();

  const branch = gridAdminCache.branch || $("gCabang")?.value || "MMBC-BGR";
  const ym = gridAdminCache.ym || $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if (!branch || !ym) return;

  const rows = [];
  document.querySelectorAll("#tbGridAdmin input.g-cell").forEach(inp => {
    const sc = normCode(inp.dataset.sc);
    const dt = normDate(inp.dataset.ymd);
    const val = (inp.value || "").trim().toUpperCase();
    if (sc && dt) {
      rows.push({ staff_code: sc, schedule_date: dt, shift_code: val });
      if (gridAdminCache?.map) {
        if (!gridAdminCache.map[sc]) gridAdminCache.map[sc] = {};
        gridAdminCache.map[sc][dt] = val;
      }
    }
  });

  if (!rows.length) return alert("Tidak ada data jadwal untuk disimpan.");
  const btn = $("btnSimpanJadwal");
  isSavingGrid = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
  }

  try {
    const res = await rpcAdmin("admin_simpan_jadwal_bulanan", { p_branch_code: branch, p_rows: rows });
    if (!res?.ok) return alert(res?.pesan || "Gagal menyimpan jadwal.");
    backupJadwalBulan = null;
    setBox("gridMsg", `Jadwal ${namaBulanYm(ym)} (${rows.length} sel) tersimpan.`, "ok");
  } finally {
    isSavingGrid = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Simpan Jadwal";
    }
  }
}

async function muatRekapAdmin() {
  const b = $("fCabang")?.value || "MMBC-BGR";
  const ym = $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN;
  isiSelectBulan("fBulanSelect", ym);
  if ($("rekapAdminCabangLogo")) $("rekapAdminCabangLogo").innerHTML = renderBranchLogoBadge(b);

  const [y, m] = ym.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const sDate = `${ym}-01`;
  const eDate = `${ym}-${String(days).padStart(2, "0")}`;
  const isSkj = isSkjCode(b);
  const tarif = UANG_MAKAN_HARIAN;
  const { startDate: okStartDate } = getPeriodeOktober(ym);

  const [rSt, rAbs, rSh, rAbsOk, rShOk] = await Promise.all([
    api("staff?is_active=eq.true&select=id,staff_code,full_name,branch_id&order=staff_code.asc"),
    api(`v_rekap_absensi?tanggal=gte.${sDate}&tanggal=lte.${eDate}&order=tanggal.asc`),
    api(`shift_schedules?schedule_date=gte.${sDate}&schedule_date=lte.${eDate}&select=staff_code,schedule_date,shift_code`),
    api(`v_rekap_absensi?tanggal=gte.${okStartDate}&tanggal=lte.${eDate}&order=tanggal.asc`),
    api(`shift_schedules?schedule_date=gte.${okStartDate}&schedule_date=lte.${eDate}&select=staff_code,schedule_date,shift_code`)
  ]);

  const staff = (rSt.ok ? await rSt.json() : []).filter(s => cocokCabang({ id_staf: s.staff_code, cabang: s.branch_id }, b));
  const absRows = (rAbs.ok ? await rAbs.json() : []).filter(x => cocokCabang(x, b));
  const shRows = rSh.ok ? await rSh.json() : [];
  const absOkRows = (rAbsOk.ok ? await rAbsOk.json() : []).filter(x => cocokCabang(x, b));
  const shOkRows = rShOk.ok ? await rShOk.json() : [];

  const shMap = {};
  shRows.forEach(x => {
    shMap[`${normCode(x.staff_code)}_${normDate(x.schedule_date)}`] = (x.shift_code || "").trim().toUpperCase();
  });

  const cutiTerpakaiOkMap = {};
  staff.forEach(s => {
    cutiTerpakaiOkMap[normCode(s.staff_code)] = 0;
  });

  shOkRows.forEach(x => {
    const sc = normCode(x.staff_code);
    const code = (x.shift_code || "").trim().toUpperCase();
    if (code === "CUTI" && cutiTerpakaiOkMap[sc] !== undefined) cutiTerpakaiOkMap[sc] += 1;
  });

  absOkRows.forEach(x => {
    const sc = normCode(x.staff_code || x.id_staf);
    const dt = normDate(x.tanggal);
    const st = String(x.status_shift || x.status || "").toLowerCase();
    if (st.includes("cuti") && shMap[`${sc}_${dt}`] !== "CUTI" && cutiTerpakaiOkMap[sc] !== undefined) {
      cutiTerpakaiOkMap[sc] += 1;
    }
  });

  const stats = {};
  staff.forEach(s => {
    const sc = normCode(s.staff_code);
    stats[sc] = {
      code: sc,
      nama: s.full_name || sc,
      hadir: 0,
      telat: 0,
      tap: 0,
      menit: 0,
      cutiBulanIni: 0,
      cutiTerpakaiOk: cutiTerpakaiOkMap[sc] || 0,
      cutiSisa: KUOTA_CUTI_AWAL - (cutiTerpakaiOkMap[sc] || 0)
    };
  });

  shRows.forEach(x => {
    const sc = normCode(x.staff_code);
    if (stats[sc] && (x.shift_code || "").trim().toUpperCase() === "CUTI") stats[sc].cutiBulanIni += 1;
  });

  const allKor = ambilSemuaKoreksi();
  const detailRows = [];
  absRows.forEach(x => {
    const sc = normCode(x.id_staf || x.staff_code);
    const tgl = normDate(x.tanggal);
    const kor = allKor[`${sc}_${tgl}`] || getKoreksiRow(sc, tgl) || {};
    const statusMode = kor.status_mode || "asli";
    const rehat = isSkj ? Math.max(0, Number(kor.rehat_menit ?? x.rehat_menit ?? 0) || 0) : 0;
    const ket = (kor.keterangan ?? x.keterangan ?? "").toString().trim();
    const mIn = fmtJamMenit(x.jam_masuk);
    const mOut = fmtJamMenit(x.jam_pulang);
    const hadirSah = isHadirSahRow(x.jam_masuk, x.status_shift || x.status || "", statusMode);

    let isTelat = Boolean(x.is_late) || String(x.status_shift || x.status || "").toLowerCase().includes("telat");
    if (statusMode === "tidak_terlambat") isTelat = false;
    else if (statusMode === "terlambat") isTelat = true;

    let statusTampil = x.status_shift || x.status || "-";
    if (statusMode === "tidak_terlambat") statusTampil = hadirSah ? "Hadir (Tidak Terlambat)" : (statusTampil || "Hadir");
    else if (statusMode === "terlambat") statusTampil = "Terlambat";

    const isTap = hadirSah && (!x.jam_pulang || mOut === "-");
    if (stats[sc]) {
      if (hadirSah) {
        stats[sc].hadir += 1;
        if (isTelat) stats[sc].telat += 1;
        if (isTap) stats[sc].tap += 1;
      }
      if (x.jam_masuk && x.jam_pulang) stats[sc].menit += hitungMenitKerja(x.jam_masuk, x.jam_pulang, rehat);
    }

    detailRows.push({
      sc,
      nama: stats[sc]?.nama || x.nama_staf || sc,
      tgl,
      mIn,
      mOut,
      hadirSah,
      statusTampil,
      statusMode,
      rehat,
      ket,
      lok: x.lokasi || x.location_note || "-",
      foto: ambilFotoRow(x)
    });
  });

  const sumList = Object.values(stats);
  if ($("thRekapSummary")) {
    $("thRekapSummary").innerHTML = isSkj
      ? `<th>Nama</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Cuti</th><th>Sisa Cuti</th><th>Jam Kerja</th>`
      : `<th>Nama</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Cuti</th><th>Sisa Cuti</th><th>Uang Makan</th>`;
  }

  if ($("tbRekapSummary")) {
    $("tbRekapSummary").innerHTML = sumList.map(s => `<tr>
      <td><span class="pill p-ket">${escAttr(s.nama)}</span></td>
      <td>${s.hadir}</td><td>${s.telat}</td><td>${s.tap}</td><td>${s.cutiBulanIni}</td><td>${s.cutiSisa}</td>
      <td>${isSkj ? `<span class="pill p-ket-mono">${escAttr(fmtDurasi(s.menit))}</span>` : `<span class="pill p-ket-mono">${escAttr(rp(s.hadir * tarif))}</span>`}</td>
    </tr>`).join("") || `<tr><td colspan="7">Belum ada data rekap.</td></tr>`;
  }

  if ($("thRekapDetail")) {
    $("thRekapDetail").innerHTML = isSkj
      ? `<th>Tanggal</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Rehat (m)</th><th>Jam Kerja</th><th>Keterangan</th><th>Lokasi</th><th>Foto</th><th>Aksi</th>`
      : `<th>Tanggal</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Uang Makan</th><th>Keterangan</th><th>Lokasi</th><th>Foto</th><th>Aksi</th>`;
  }

  if ($("tbRekapDetail")) {
    $("tbRekapDetail").innerHTML = detailRows.map(r => {
      const um = r.hadirSah ? tarif : 0;
      const jk = (r.mIn !== "-" && r.mOut !== "-") ? fmtDurasi(hitungMenitKerja(r.mIn, r.mOut, r.rehat)) : "-";
      const ketCell = r.ket ? `<span class="pill p-ket">${escAttr(r.ket)}</span>` : `<span class="pill">-</span>`;
      const aksiBtn = `<button type="button" class="btn btn-xs btn-m" onclick="bukaEditAbsen('${escAttr(r.sc)}','${escAttr(r.nama)}','${escAttr(r.tgl)}',${r.rehat},'${escAttr(r.ket)}','${escAttr(r.statusMode)}','${escAttr(b)}')">Edit</button>`;
      return isSkj
        ? `<tr><td><span class="pill p-ket">${escAttr(r.tgl)}</span></td><td><span class="pill p-ket">${escAttr(r.nama)}</span></td><td>${escAttr(r.mIn)}</td><td>${escAttr(r.mOut)}</td><td><span class="pill">${escAttr(r.statusTampil)}</span></td><td>${r.rehat}</td><td><span class="pill p-ket-mono">${escAttr(jk)}</span></td><td>${ketCell}</td><td><span class="pill p-ket">${escAttr(r.lok)}</span></td><td>${renderFotoAdminCell(r.foto, r.nama, r.tgl)}</td><td>${aksiBtn}</td></tr>`
        : `<tr><td><span class="pill p-ket">${escAttr(r.tgl)}</span></td><td><span class="pill p-ket">${escAttr(r.nama)}</span></td><td>${escAttr(r.mIn)}</td><td>${escAttr(r.mOut)}</td><td><span class="pill">${escAttr(r.statusTampil)}</span></td><td><span class="pill p-ket-mono">${escAttr(rp(um))}</span></td><td>${ketCell}</td><td><span class="pill p-ket">${escAttr(r.lok)}</span></td><td>${renderFotoAdminCell(r.foto, r.nama, r.tgl)}</td><td>${aksiBtn}</td></tr>`;
    }).join("") || `<tr><td colspan="${isSkj ? 11 : 10}">Belum ada rincian absensi bulan ini.</td></tr>`;
  }

  rekapBulanCache = { cabang: b, ym, labelBln: namaBulanYm(ym), isSkj, tarif, staffSummary: sumList, absenRows: detailRows };
}

function exportRekapBulanExcel() {
  if (!rekapBulanCache.absenRows.length && !rekapBulanCache.staffSummary.length) return alert("Muat rekap dulu sebelum export Excel.");
  const { cabang: b, ym, labelBln, isSkj, tarif, staffSummary, absenRows } = rekapBulanCache;

  const sumRowsHtml = staffSummary.map(s => isSkj
    ? `<tr><td>${escExcel(s.nama)}</td><td>${s.hadir}</td><td>${s.telat}</td><td>${s.tap}</td><td>${s.cutiBulanIni}</td><td>${s.cutiSisa}</td><td>${escExcel(fmtDurasi(s.menit))}</td></tr>`
    : `<tr><td>${escExcel(s.nama)}</td><td>${s.hadir}</td><td>${s.telat}</td><td>${s.tap}</td><td>${s.cutiBulanIni}</td><td>${s.cutiSisa}</td><td>${s.hadir * tarif}</td></tr>`
  ).join("");

  const detRowsHtml = absenRows.map(r => {
    const um = r.hadirSah ? tarif : 0;
    const jk = (r.mIn !== "-" && r.mOut !== "-") ? fmtDurasi(hitungMenitKerja(r.mIn, r.mOut, r.rehat)) : "-";
    return isSkj
      ? `<tr><td>${escExcel(r.tgl)}</td><td>${escExcel(r.nama)}</td><td>${escExcel(r.mIn)}</td><td>${escExcel(r.mOut)}</td><td>${escExcel(r.statusTampil)}</td><td>${r.rehat}</td><td>${escExcel(jk)}</td><td>${escExcel(r.ket || "-")}</td><td>${escExcel(r.lok)}</td></tr>`
      : `<tr><td>${escExcel(r.tgl)}</td><td>${escExcel(r.nama)}</td><td>${escExcel(r.mIn)}</td><td>${escExcel(r.mOut)}</td><td>${escExcel(r.statusTampil)}</td><td>${um}</td><td>${escExcel(r.ket || "-")}</td><td>${escExcel(r.lok)}</td></tr>`;
  }).join("");

  const xls = `<html><head><meta charset="utf-8" /></head><body><h3>Rekap ${escExcel(CAPSUP_CABANG[b] || b)} - ${escExcel(labelBln)}</h3><table border="1"><thead><tr>${isSkj ? "<th>Nama</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Cuti</th><th>Sisa Cuti</th><th>Jam Kerja</th>" : "<th>Nama</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Cuti</th><th>Sisa Cuti</th><th>Uang Makan</th>"}</tr></thead><tbody>${sumRowsHtml}</tbody></table><br/><table border="1"><thead><tr>${isSkj ? "<th>Tanggal</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Rehat</th><th>Jam Kerja</th><th>Keterangan</th><th>Lokasi</th>" : "<th>Tanggal</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Uang Makan</th><th>Keterangan</th><th>Lokasi</th>"}</tr></thead><tbody>${detRowsHtml}</tbody></table></body></html>`;
  const blob = new Blob([xls], { type: "application/vnd.ms-excel;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Rekap_${b}_${ym}.xls`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function muatQrCabang() {
  const b = $("qrCabangSelect")?.value || "MMBC-BGR";
  if ($("qrAdminCabangLogo")) $("qrAdminCabangLogo").innerHTML = renderBranchLogoBadge(b);
  const cari = ($("qrCariInput")?.value || "").trim().toLowerCase();
  const r = await api("staff?is_active=eq.true&select=staff_code,full_name,branch_id&order=staff_code.asc");
  let list = (r.ok ? await r.json() : []).filter(s => cocokCabang({ id_staf: s.staff_code, cabang: s.branch_id }, b));
  if (cari) {
    list = list.filter(s => (s.full_name || "").toLowerCase().includes(cari) || (s.staff_code || "").toLowerCase().includes(cari));
  }
  const box = $("qrGrid");
  if (!box) return;
  if (!list.length) {
    box.innerHTML = `<div class="ket-note">Tidak ada staf aktif yang cocok.</div>`;
    return;
  }
  box.innerHTML = list.map((s, i) => `<div class="qr-item"><div><b>${escAttr(s.full_name || s.staff_code)}</b><div class="ket-note">${escAttr(s.staff_code)}</div></div><div id="qrBox_${i}"></div><div class="ket-note">${escAttr(CAPSUP_CABANG[b] || b)}</div></div>`).join("");
  list.forEach((s, i) => {
    const el = $(`qrBox_${i}`);
    if (!el) return;
    if (window.QRCode) new QRCode(el, { text: String(s.staff_code || "").trim().toUpperCase(), width: 120, height: 120 });
    else el.textContent = s.staff_code;
  });
}

window.addEventListener("DOMContentLoaded", async () => {
  updateCopyrightYear();
  mountStaticBranchLogos();
  updateJamBerjalan();
  setInterval(updateJamBerjalan, 1000);
  perbaruiLinkWa();
  siapkanSemuaDropdownBulan(BULAN_MULAI_DROPDOWN);
  if ($("lokasiSelect")) $("lokasiSelect").addEventListener("change", updateLiveOverlay);

  const savedSess = muatSesiAdminMemori();
  if (savedSess) {
    adminSession = savedSess;
    isAdmin = true;
  }
  perbaruiBadgeCabang();
  await muatCabang();
  await ambilIp();
});
