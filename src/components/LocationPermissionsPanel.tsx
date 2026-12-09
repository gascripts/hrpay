"use client";

import { useMemo, useState } from "react";
import {
  MapPin,
  ShieldCheck,
  Trash2,
  CheckSquare,
  Square,
  Search,
  Users,
  Building2,
  Edit3,
  Plus,
} from "lucide-react";
import { Department, Employee, EmployeeLocation, GeofenceLocation } from "@/types/hr";
import { GpsMapPicker } from "./GpsMapPicker";

interface Props {
  employees: Employee[];
  departments: Department[];
  locations: GeofenceLocation[];
  employeeLocations: EmployeeLocation[];
  onCallHrApi: (action: string, payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
}

const CHANNEL_LABELS: Record<string, string> = {
  gps: "📍 พิกัด GPS + แผนที่",
  wifi: "📶 จุดเช็คอิน WiFi",
  beacon: "📡 Beacon ไร้สัมผัส",
  kiosk: "🖥️ จุดลงเวลากลาง (Kiosk)",
};

export function LocationPermissionsPanel({
  employees,
  departments,
  locations,
  employeeLocations,
  onCallHrApi,
}: Props) {
  // 1. Add / Edit Geofence Location State
  const [editingLocationId, setEditingLocationId] = useState<number | null>(null);
  const [locForm, setLocForm] = useState({
    name: "",
    address: "",
    latitude: "16.321178",
    longitude: "103.299226",
    radiusMeters: "250",
    channelType: "gps" as "gps" | "wifi" | "beacon" | "kiosk",
  });

  // 2. Multi-Select Permission Assignment State
  const [selectedLocationIds, setSelectedLocationIds] = useState<number[]>(() =>
    locations[0]?.id ? [Number(locations[0].id)] : []
  );
  const [targetType, setTargetType] = useState<"department" | "employee">("department");
  const [selectedDeptIds, setSelectedDeptIds] = useState<number[]>([]);
  const [selectedEmpIds, setSelectedEmpIds] = useState<number[]>([]);

  // Search & Filter
  const [deptSearch, setDeptSearch] = useState("");
  const [empSearch, setEmpSearch] = useState("");
  const [empDeptFilter, setEmpDeptFilter] = useState<string>("all");

  const filteredDepartments = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.sub_code || "").toLowerCase().includes(q)
    );
  }, [departments, deptSearch]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (empDeptFilter !== "all" && String(e.department_id) !== empDeptFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.full_name.toLowerCase().includes(q) ||
        e.emp_code.toLowerCase().includes(q) ||
        (e.department_name || "").toLowerCase().includes(q)
      );
    });
  }, [employees, empSearch, empDeptFilter]);

  const toggleId = (list: number[], id: number, setter: (next: number[]) => void) => {
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else {
      setter([...list, id]);
    }
  };

  const resetLocForm = () => {
    setEditingLocationId(null);
    setLocForm({
      name: "",
      address: "",
      latitude: "16.321178",
      longitude: "103.299226",
      radiusMeters: "250",
      channelType: "gps",
    });
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onCallHrApi(
      "upsert_location",
      { ...locForm, id: editingLocationId || undefined },
      editingLocationId ? `อัปเดตจุดพิกัด "${locForm.name}" เรียบร้อย` : `เพิ่มจุดพิกัด "${locForm.name}" เรียบร้อย`
    );
    if (ok) {
      resetLocForm();
    }
  };

  const handleAssignPermissions = async () => {
    const activeLocIds =
      selectedLocationIds.length > 0
        ? selectedLocationIds
        : locations[0]?.id
        ? [Number(locations[0].id)]
        : [];

    if (activeLocIds.length === 0) return;

    if (targetType === "department") {
      if (selectedDeptIds.length === 0) return;
      const isAllDepts = selectedDeptIds.length === departments.length && departments.length > 0;
      const ok = await onCallHrApi(
        "assign_location",
        {
          targetType: "department",
          locationIds: activeLocIds,
          departmentIds: selectedDeptIds,
          assignAllDepartments: isAllDepts,
        },
        `มอบสิทธิ์ ${activeLocIds.length} จุดลงเวลา ให้ ${
          isAllDepts ? "ทุกแผนก (ทั้งหมด)" : `${selectedDeptIds.length} แผนก`
        } เรียบร้อย`
      );
      if (ok) setSelectedDeptIds([]);
    } else {
      if (selectedEmpIds.length === 0) return;
      const isAllEmps = selectedEmpIds.length === employees.length && employees.length > 0;
      const ok = await onCallHrApi(
        "assign_location",
        {
          targetType: "employee",
          locationIds: activeLocIds,
          employeeIds: selectedEmpIds,
          assignAllEmployees: isAllEmps,
        },
        `มอบสิทธิ์ ${activeLocIds.length} จุดลงเวลา ให้ ${
          isAllEmps ? "พนักงานทุกคน (ทั้งหมด)" : `พนักงาน ${selectedEmpIds.length} คน`
        } เรียบร้อย`
      );
      if (ok) setSelectedEmpIds([]);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* LEFT COLUMN: Add / Edit GPS Location */}
      <form onSubmit={handleSaveLocation} className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-pink-600" />
            {editingLocationId ? "แก้ไขจุดพิกัด GPS" : "เพิ่มจุดพิกัด GPS ใหม่"}
          </h3>
          {editingLocationId && (
            <button
              type="button"
              onClick={resetLocForm}
              className="text-xs font-bold text-slate-500 hover:text-slate-700 bg-slate-100 px-2.5 py-1 rounded-xl"
            >
              + สลับไปเพิ่มจุดใหม่
            </button>
          )}
        </div>

        <div className="space-y-2.5 text-xs">
          <input
            required
            placeholder="ชื่อจุดลงเวลา (เช่น สำนักงานมหาสารคาม / สาขา 2)"
            value={locForm.name}
            onChange={(e) => setLocForm({ ...locForm, name: e.target.value })}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={locForm.channelType}
              onChange={(e) =>
                setLocForm({
                  ...locForm,
                  channelType: e.target.value as "gps" | "wifi" | "beacon" | "kiosk",
                })
              }
              className="rounded-2xl border border-slate-200 bg-white px-3 py-2 font-semibold"
            >
              <option value="gps">📍 พิกัด GPS + แผนที่</option>
              <option value="wifi">📶 จุดเช็คอิน WiFi</option>
              <option value="beacon">📡 Beacon ไร้สัมผัส</option>
              <option value="kiosk">🖥️ จุดลงเวลากลาง (Kiosk)</option>
            </select>
            <input
              placeholder="ที่อยู่ / รายละเอียดสถานที่"
              value={locForm.address}
              onChange={(e) => setLocForm({ ...locForm, address: e.target.value })}
              className="rounded-2xl border border-slate-200 bg-white px-3 py-2"
            />
          </div>

          <GpsMapPicker
            latitude={Number(locForm.latitude) || 16.321178}
            longitude={Number(locForm.longitude) || 103.299226}
            radiusMeters={Number(locForm.radiusMeters) || 250}
            onChange={(lat, lng, addr) =>
              setLocForm((prev) => ({
                ...prev,
                latitude: String(lat),
                longitude: String(lng),
                address: addr || prev.address,
              }))
            }
            onRadiusChange={(r) => setLocForm((prev) => ({ ...prev, radiusMeters: String(r) }))}
          />

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-bold text-slate-500">Latitude</label>
              <input
                required
                type="number"
                step="any"
                value={locForm.latitude}
                onChange={(e) => setLocForm({ ...locForm, latitude: e.target.value })}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500">Longitude</label>
              <input
                required
                type="number"
                step="any"
                value={locForm.longitude}
                onChange={(e) => setLocForm({ ...locForm, longitude: e.target.value })}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500">รัศมี (เมตร)</label>
              <input
                required
                type="number"
                min={10}
                value={locForm.radiusMeters}
                onChange={(e) => setLocForm({ ...locForm, radiusMeters: e.target.value })}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="w-full rounded-2xl bg-gradient-to-r from-pink-600 to-rose-500 hover:opacity-95 text-white py-3 font-bold text-sm shadow-lg flex items-center justify-center gap-1.5"
        >
          {editingLocationId ? (
            <>
              <Edit3 className="w-4 h-4" /> บันทึกการแก้ไขจุดพิกัด
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" /> เพิ่มจุดพิกัด GPS ใหม่
            </>
          )}
        </button>

        {/* All Configured Locations List */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <h4 className="text-xs font-bold text-slate-600 uppercase">
            จุดพิกัดทั้งหมดในระบบ ({locations.length} จุด)
          </h4>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {locations.map((l) => (
              <div
                key={l.id}
                className={`rounded-2xl border p-3 flex items-center justify-between gap-2 text-xs ${
                  editingLocationId === l.id
                    ? "border-pink-400 bg-pink-50/60"
                    : "border-slate-200 bg-white/90"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                      {CHANNEL_LABELS[l.channel_type || "gps"] || "GPS"}
                    </span>
                    <p className="font-bold text-slate-800 truncate">{l.name}</p>
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {Number(l.latitude).toFixed(6)}, {Number(l.longitude).toFixed(6)} • รัศมี {l.radius_meters} ม.
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLocationId(l.id);
                      setLocForm({
                        name: l.name,
                        address: l.address || "",
                        latitude: String(l.latitude),
                        longitude: String(l.longitude),
                        radiusMeters: String(l.radius_meters),
                        channelType: (l.channel_type as "gps" | "wifi" | "beacon" | "kiosk") || "gps",
                      });
                    }}
                    className="text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 rounded-xl"
                  >
                    แก้ไข
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCallHrApi("delete_geofence_location", { id: l.id }, `ลบจุดพิกัด "${l.name}" แล้ว`)
                    }
                    title="ลบจุดพิกัดนี้"
                    className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* RIGHT COLUMN: Multi-Select Checkbox Permissions */}
      <div className="lg:col-span-7 space-y-6">
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              กำหนดสิทธิ์จุดลงเวลา (เลือกได้หลายจุด / หลายแผนก / หลายคน / ทั้งหมด)
            </h3>
          </div>

          {/* Step 1: Select Location(s) Checkboxes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                1. เลือกจุดพิกัดลงเวลา ({selectedLocationIds.length}/{locations.length} จุด)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedLocationIds(locations.map((l) => Number(l.id)))}
                  className="text-indigo-600 font-bold hover:underline"
                >
                  เลือกทุกจุด
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedLocationIds([])}
                  className="text-slate-500 font-bold hover:underline"
                >
                  ล้าง
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1">
              {locations.map((loc) => {
                const checked = selectedLocationIds.includes(Number(loc.id));
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => toggleId(selectedLocationIds, Number(loc.id), setSelectedLocationIds)}
                    className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left text-xs transition ${
                      checked
                        ? "border-indigo-500 bg-indigo-50/80 text-indigo-950 font-bold shadow-sm"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate">{loc.name}</p>
                      <p className="text-[10px] text-slate-500 font-normal">รัศมี {loc.radius_meters} ม.</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Target Mode Tabs (Departments vs Individuals) */}
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">2. เลือกกลุ่มเป้าหมายที่อนุญาตให้ลงเวลา</span>
              <div className="inline-flex rounded-2xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setTargetType("department")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition ${
                    targetType === "department" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" /> เลือกตามแผนก (หลายแผนก/ทั้งหมด)
                </button>
                <button
                  type="button"
                  onClick={() => setTargetType("employee")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition ${
                    targetType === "employee" ? "bg-white text-amber-700 shadow-sm" : "text-slate-600"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" /> เลือกรายบุคคล (หลายคน/ทั้งหมด)
                </button>
              </div>
            </div>

            {targetType === "department" ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      placeholder="ค้นหาชื่อแผนก หรือ รหัสแผนก..."
                      value={deptSearch}
                      onChange={(e) => setDeptSearch(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedDeptIds(departments.map((d) => Number(d.id)))}
                      className="rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 font-bold"
                    >
                      ✓ เลือกทุกแผนก ({departments.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDeptIds([])}
                      className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 px-2.5 py-1.5 font-bold"
                    >
                      ล้าง
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto p-1">
                  {filteredDepartments.map((dept) => {
                    const checked = selectedDeptIds.includes(Number(dept.id));
                    const empCount = employees.filter((e) => e.department_id === dept.id).length;
                    return (
                      <button
                        key={dept.id}
                        type="button"
                        onClick={() => toggleId(selectedDeptIds, Number(dept.id), setSelectedDeptIds)}
                        className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left text-xs transition ${
                          checked
                            ? "border-indigo-500 bg-indigo-50 text-indigo-950 font-bold"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate">
                            {dept.parent_name ? `${dept.parent_name} → ` : ""}
                            {dept.name}
                          </p>
                          <p className="text-[10px] text-slate-500 font-normal">
                            รหัส {dept.code}
                            {dept.sub_code ? `/${dept.sub_code}` : ""} • สมาชิก {empCount} คน
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                  หมายเหตุ: พนักงานที่ถูกกำหนดสิทธิ์แบบรายบุคคล จะถูกล็อกให้ลงเวลาได้เฉพาะจุดที่กำหนดให้คนนั้นเท่านั้น
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      placeholder="ค้นหาชื่อ / รหัสพนักงาน..."
                      value={empSearch}
                      onChange={(e) => setEmpSearch(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                  <select
                    value={empDeptFilter}
                    onChange={(e) => setEmpDeptFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="all">ทุกแผนก</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setSelectedEmpIds(filteredEmployees.map((e) => Number(e.id)))}
                    className="rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 px-3 py-1.5 text-xs font-bold"
                  >
                    ✓ เลือกทั้งหมด ({filteredEmployees.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEmpIds([])}
                    className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 px-2.5 py-1.5 text-xs font-bold"
                  >
                    ล้าง
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto p-1">
                  {filteredEmployees.map((emp) => {
                    const checked = selectedEmpIds.includes(Number(emp.id));
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => toggleId(selectedEmpIds, Number(emp.id), setSelectedEmpIds)}
                        className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left text-xs transition ${
                          checked
                            ? "border-amber-500 bg-amber-50 text-amber-950 font-bold"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-amber-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate">{emp.full_name}</p>
                          <p className="text-[10px] text-slate-500 font-normal truncate">
                            {emp.emp_code} • {emp.department_name || "-"}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={
                selectedLocationIds.length === 0 ||
                (targetType === "department" ? selectedDeptIds.length === 0 : selectedEmpIds.length === 0)
              }
              onClick={handleAssignPermissions}
              className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:opacity-95 text-white py-3 text-xs sm:text-sm font-bold shadow-lg disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4 inline mr-1.5" />
              {targetType === "department"
                ? `บันทึกมอบสิทธิ์ (${selectedLocationIds.length} จุด → ${selectedDeptIds.length} แผนก)`
                : `บันทึกมอบสิทธิ์ (${selectedLocationIds.length} จุด → พนักงาน ${selectedEmpIds.length} คน)`}
            </button>
          </div>
        </div>

        {/* Active Permissions List Grouped by Location */}
        <div className="glass-card rounded-3xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-600 uppercase">
              สิทธิ์การลงเวลาปัจจุบัน ({employeeLocations.length} รายการ)
            </h4>
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {locations.map((loc) => {
              const items = employeeLocations.filter((el) => Number(el.location_id) === Number(loc.id));
              if (items.length === 0) return null;
              return (
                <div key={loc.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <p className="font-bold text-xs text-indigo-700 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" /> {loc.name} ({items.length} สิทธิ์)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onCallHrApi(
                          "clear_location_assignments",
                          { locationId: loc.id },
                          `ล้างสิทธิ์ทั้งหมดของจุด "${loc.name}" แล้ว`
                        )
                      }
                      className="text-[11px] font-bold text-rose-500 hover:underline"
                    >
                      ล้างสิทธิ์จุดนี้ทั้งหมด
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {items.map((el) => {
                      const emp = employees.find((e) => Number(e.id) === Number(el.employee_id));
                      const dept = departments.find((d) => Number(d.id) === Number(el.department_id));
                      const isEmp = Boolean(emp);
                      return (
                        <span
                          key={el.id}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-bold ${
                            isEmp
                              ? "bg-amber-50 text-amber-900 border border-amber-200"
                              : "bg-indigo-50 text-indigo-800 border border-indigo-200"
                          }`}
                        >
                          {isEmp ? `👤 ${emp?.full_name}` : dept ? `🏢 แผนก ${dept.name}` : "-"}
                          <button
                            type="button"
                            onClick={() => onCallHrApi("remove_location", { id: el.id }, "ลบสิทธิ์จุดลงเวลาแล้ว")}
                            className="text-rose-500 hover:text-rose-700 ml-0.5"
                            title="ลบสิทธิ์นี้"
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {employeeLocations.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-4">ยังไม่มีการกำหนดสิทธิ์จุดลงเวลา</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}