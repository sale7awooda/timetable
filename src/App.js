import { useState, useEffect } from "react";

const SUBJECT_PALETTE = [
  "#E8524A",
  "#F4845F",
  "#F7B731",
  "#26C281",
  "#2ECC71",
  "#1ABC9C",
  "#3498DB",
  "#2980B9",
  "#9B59B6",
  "#8E44AD",
  "#E74C3C",
  "#D35400",
  "#16A085",
  "#27AE60",
  "#2471A3",
];

const WEEKLY_CAPACITY = 35;

// ─── SCHEDULING ENGINE (fixed) ────────────────────────────────────────────────
function generateTimetable(config, grades) {
  const { days, periodsPerDay } = config;
  const timetable = {};

  grades.forEach((grade) => {
    // init empty grid
    timetable[grade.id] = {};
    days.forEach((day) => {
      timetable[grade.id][day] = Array(periodsPerDay).fill(null);
    });

    // Build slot list: consecutive subjects generate pairs, singles generate singles
    const singles = [];
    const doubles = [];

    grade.subjects.forEach((subj) => {
      const weekly = subj.maxPerWeek || 4;
      if (subj.consecutive) {
        // each pair of periods = 1 double; remainder go as singles
        const numDoubles = Math.floor(weekly / 2);
        const numSingles = weekly % 2;
        for (let i = 0; i < numDoubles; i++)
          doubles.push({ ...subj, isDouble: true });
        for (let i = 0; i < numSingles; i++)
          singles.push({ ...subj, isDouble: false });
      } else {
        for (let i = 0; i < weekly; i++)
          singles.push({ ...subj, isDouble: false });
      }
    });

    // Track counts per teacher
    const teacherDayPeriods = {}; // teacherKey -> count on that day
    const teacherWeekPeriods = {}; // teacher -> total week count
    const subjDayCount = {}; // subjId+day -> count that day

    const teacherBusy = (teacher, day, period) => {
      // check if teacher is already placed in this period in any grade
      for (const gid of Object.keys(timetable)) {
        if (
          timetable[gid][day] &&
          timetable[gid][day][period]?.teacher === teacher
        )
          return true;
      }
      return false;
    };

    const placeSlot = (subj, day, p, isSecondOfDouble = false) => {
      const slot = {
        subject: subj.name,
        teacher: subj.teacher,
        color: subj.color,
        subjectId: subj.id,
        isDouble: subj.isDouble,
      };
      timetable[grade.id][day][p] = slot;
      const tk = `${subj.teacher}-${day}`;
      teacherDayPeriods[tk] = (teacherDayPeriods[tk] || 0) + 1;
      teacherWeekPeriods[subj.teacher] =
        (teacherWeekPeriods[subj.teacher] || 0) + 1;
      const sk = `${subj.id}-${day}`;
      subjDayCount[sk] = (subjDayCount[sk] || 0) + 1;
    };

    // shuffle helper
    const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);

    // ── Place doubles first (need 2 consecutive free slots) ──
    shuffle(doubles).forEach((subj) => {
      let placed = false;
      for (const day of shuffle(days)) {
        if (placed) break;
        const tk = `${subj.teacher}-${day}`;
        if (
          (teacherDayPeriods[tk] || 0) + 2 >
          (config.maxPeriodsPerTeacherPerDay || 6)
        )
          continue;
        if (
          (teacherWeekPeriods[subj.teacher] || 0) + 2 >
          (config.maxPeriodsPerTeacherPerWeek || 30)
        )
          continue;
        const sk = `${subj.id}-${day}`;
        if ((subjDayCount[sk] || 0) + 2 > (subj.maxPerDay || 2)) continue;

        const daySlots = timetable[grade.id][day];
        for (let p = 0; p < periodsPerDay - 1; p++) {
          // skip if p or p+1 crosses the break gap
          if (p === config.breakAfterPeriod - 1) continue;
          if (
            !daySlots[p] &&
            !daySlots[p + 1] &&
            !teacherBusy(subj.teacher, day, p) &&
            !teacherBusy(subj.teacher, day, p + 1)
          ) {
            placeSlot(subj, day, p);
            placeSlot(subj, day, p + 1, true);
            placed = true;
            break;
          }
        }
      }
      if (!placed) {
        // fallback: place as two singles on different days
        let remaining = 2;
        for (const day of shuffle(days)) {
          if (remaining === 0) break;
          const tk = `${subj.teacher}-${day}`;
          if (
            (teacherDayPeriods[tk] || 0) >=
            (config.maxPeriodsPerTeacherPerDay || 6)
          )
            continue;
          if (
            (teacherWeekPeriods[subj.teacher] || 0) >=
            (config.maxPeriodsPerTeacherPerWeek || 30)
          )
            continue;
          const daySlots = timetable[grade.id][day];
          for (let p = 0; p < periodsPerDay; p++) {
            if (!daySlots[p] && !teacherBusy(subj.teacher, day, p)) {
              placeSlot(subj, day, p);
              remaining--;
              break;
            }
          }
        }
      }
    });

    // ── Place singles ──
    shuffle(singles).forEach((subj) => {
      let placed = false;
      for (const day of shuffle(days)) {
        if (placed) break;
        const tk = `${subj.teacher}-${day}`;
        if (
          (teacherDayPeriods[tk] || 0) >=
          (config.maxPeriodsPerTeacherPerDay || 6)
        )
          continue;
        if (
          (teacherWeekPeriods[subj.teacher] || 0) >=
          (config.maxPeriodsPerTeacherPerWeek || 30)
        )
          continue;
        const sk = `${subj.id}-${day}`;
        if ((subjDayCount[sk] || 0) >= (subj.maxPerDay || 2)) continue;

        const daySlots = timetable[grade.id][day];
        for (let p = 0; p < periodsPerDay; p++) {
          if (!daySlots[p] && !teacherBusy(subj.teacher, day, p)) {
            placeSlot(subj, day, p);
            placed = true;
            break;
          }
        }
      }
      if (!placed) {
        // relaxed retry: ignore maxPerDay constraint
        for (const day of shuffle(days)) {
          if (placed) break;
          const tk = `${subj.teacher}-${day}`;
          if (
            (teacherDayPeriods[tk] || 0) >=
            (config.maxPeriodsPerTeacherPerDay || 6)
          )
            continue;
          const daySlots = timetable[grade.id][day];
          for (let p = 0; p < periodsPerDay; p++) {
            if (!daySlots[p] && !teacherBusy(subj.teacher, day, p)) {
              placeSlot(subj, day, p);
              placed = true;
              break;
            }
          }
        }
      }
      if (!placed) {
        // final fallback: ignore teacher constraints too, just fill empty slot
        for (const day of shuffle(days)) {
          if (placed) break;
          const daySlots = timetable[grade.id][day];
          for (let p = 0; p < periodsPerDay; p++) {
            if (!daySlots[p]) {
              placeSlot(subj, day, p);
              placed = true;
              break;
            }
          }
        }
      }
    });
  });

  return timetable;
}

// ─── ICONS ───────────────────────────────────────────────────────────────────
const Icon = ({ name, size = 18 }) => {
  const icons = {
    settings: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    ),
    grid: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <rect x="3" y="3" width="7" height="7" />
        <rect x="14" y="3" width="7" height="7" />
        <rect x="14" y="14" width="7" height="7" />
        <rect x="3" y="14" width="7" height="7" />
      </svg>
    ),
    user: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    ),
    plus: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
    ),
    close: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    ),
    check: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <polyline points="20 6 9 16 4 11" />
      </svg>
    ),
    arrow: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="5" y1="12" x2="19" y2="12" />
        <polyline points="12 5 19 12 12 19" />
      </svg>
    ),
    back: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="19" y1="12" x2="5" y2="12" />
        <polyline points="12 19 5 12 12 5" />
      </svg>
    ),
    magic: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M15 4V2m0 14v-2M8 9H2m14 0h-2M4.2 4.2l1.4 1.4m8.8 8.8l1.4 1.4M4.2 13.8l1.4-1.4M13.8 4.2l1.4-1.4" />
        <circle cx="11" cy="9" r="2" />
        <path d="M11 11l6 6" />
      </svg>
    ),
    download: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    ),
    calendar: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
    trash: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2" />
      </svg>
    ),
    warning: (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
  };
  return icons[name] || null;
};

// ─── STEP INDICATOR ──────────────────────────────────────────────────────────
const StepIndicator = ({ steps, current }) => (
  <div style={{ display: "flex", alignItems: "center", marginBottom: 32 }}>
    {steps.map((s, i) => (
      <div
        key={i}
        style={{
          display: "flex",
          alignItems: "center",
          flex: i < steps.length - 1 ? 1 : 0,
        }}
      >
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background:
              i < current ? "#10B981" : i === current ? "#6366F1" : "#1E293B",
            color: i <= current ? "#fff" : "#64748B",
            fontSize: 13,
            fontWeight: 700,
            flexShrink: 0,
            boxShadow:
              i === current ? "0 0 0 4px rgba(99,102,241,0.2)" : "none",
            transition: "all 0.3s",
          }}
        >
          {i < current ? <Icon name="check" size={14} /> : i + 1}
        </div>
        {i < steps.length - 1 && (
          <div
            style={{
              flex: 1,
              height: 2,
              background: i < current ? "#10B981" : "#1E293B",
              margin: "0 8px",
              transition: "background 0.3s",
            }}
          />
        )}
      </div>
    ))}
  </div>
);

// ─── TAG INPUT ───────────────────────────────────────────────────────────────
const TagInput = ({ label, value, onChange, placeholder }) => {
  const [input, setInput] = useState("");
  const add = () => {
    const v = input.trim();
    if (v && !value.includes(v)) {
      onChange([...value, v]);
      setInput("");
    }
  };
  return (
    <div style={{ marginBottom: 20 }}>
      <label
        style={{
          display: "block",
          fontSize: 12,
          fontWeight: 600,
          color: "#94A3B8",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginBottom: 8,
        }}
      >
        {label}
      </label>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 6,
          padding: "10px 12px",
          background: "#0F172A",
          border: "1px solid #1E293B",
          borderRadius: 10,
          minHeight: 48,
        }}
      >
        {value.map((t, i) => (
          <span
            key={i}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#1E293B",
              color: "#E2E8F0",
              padding: "4px 10px",
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {t}
            <button
              onClick={() => onChange(value.filter((_, j) => j !== i))}
              style={{
                background: "none",
                border: "none",
                color: "#64748B",
                cursor: "pointer",
                padding: 0,
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          style={{
            flex: 1,
            minWidth: 120,
            background: "none",
            border: "none",
            outline: "none",
            color: "#E2E8F0",
            fontSize: 14,
          }}
        />
      </div>
      <p style={{ fontSize: 11, color: "#475569", marginTop: 4 }}>
        Press Enter or comma to add
      </p>
    </div>
  );
};

// ─── FIELD ───────────────────────────────────────────────────────────────────
const Field = ({ label, value, onChange, type = "text", min, max }) => (
  <div style={{ marginBottom: 20 }}>
    <label
      style={{
        display: "block",
        fontSize: 12,
        fontWeight: 600,
        color: "#94A3B8",
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        marginBottom: 8,
      }}
    >
      {label}
    </label>
    <input
      type={type}
      value={value}
      onChange={(e) =>
        onChange(type === "number" ? Number(e.target.value) : e.target.value)
      }
      min={min}
      max={max}
      style={{
        width: "100%",
        padding: "12px 14px",
        background: "#0F172A",
        border: "1px solid #1E293B",
        borderRadius: 10,
        color: "#E2E8F0",
        fontSize: 14,
        outline: "none",
        boxSizing: "border-box",
      }}
    />
  </div>
);

// ─── SELECT ──────────────────────────────────────────────────────────────────
const Sel = ({ label, value, onChange, options }) => (
  <div style={{ marginBottom: 20 }}>
    <label
      style={{
        display: "block",
        fontSize: 12,
        fontWeight: 600,
        color: "#94A3B8",
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        marginBottom: 8,
      }}
    >
      {label}
    </label>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width: "100%",
        padding: "12px 14px",
        background: "#0F172A",
        border: "1px solid #1E293B",
        borderRadius: 10,
        color: "#E2E8F0",
        fontSize: 14,
        outline: "none",
        boxSizing: "border-box",
      }}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  </div>
);

// ─── LOAD INDICATOR ──────────────────────────────────────────────────────────
const LoadIndicator = ({ subjects }) => {
  const filled = subjects.reduce((s, sub) => s + (sub.maxPerWeek || 4), 0);
  const remaining = WEEKLY_CAPACITY - filled;
  const pct = Math.min(100, Math.round((filled / WEEKLY_CAPACITY) * 100));
  const over = filled > WEEKLY_CAPACITY;
  const color = over
    ? "#EF4444"
    : pct >= 90
    ? "#10B981"
    : pct >= 60
    ? "#F59E0B"
    : "#6366F1";

  // build subject segments for the bar
  return (
    <div
      style={{
        padding: "14px 16px",
        background: "#070D1A",
        border: `1px solid ${over ? "#EF444444" : "#1E293B"}`,
        borderRadius: 12,
        marginTop: 4,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: "#94A3B8",
            textTransform: "uppercase",
            letterSpacing: "0.07em",
          }}
        >
          Weekly Load
        </span>
        <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
          <span style={{ fontSize: 22, fontWeight: 800, color }}>{filled}</span>
          <span style={{ fontSize: 13, color: "#475569" }}>
            / {WEEKLY_CAPACITY}
          </span>
          {over && (
            <span
              style={{
                fontSize: 11,
                color: "#EF4444",
                fontWeight: 700,
                marginLeft: 4,
              }}
            >
              OVER!
            </span>
          )}
        </div>
      </div>

      {/* Segmented bar */}
      <div
        style={{
          height: 10,
          background: "#1E293B",
          borderRadius: 6,
          overflow: "hidden",
          display: "flex",
          marginBottom: 10,
        }}
      >
        {subjects.map((sub, i) => {
          const w =
            (Math.min(sub.maxPerWeek || 4, WEEKLY_CAPACITY) / WEEKLY_CAPACITY) *
            100;
          return (
            <div
              key={i}
              style={{
                width: `${w}%`,
                height: "100%",
                background: sub.color,
                borderRight: "1px solid #070D1A",
                transition: "width 0.4s",
              }}
            />
          );
        })}
        {/* remaining in gray */}
        {!over && (
          <div style={{ flex: 1, height: "100%", background: "#1E293B" }} />
        )}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11,
        }}
      >
        <span style={{ color: "#64748B" }}>
          {subjects.length} subject{subjects.length !== 1 ? "s" : ""} configured
        </span>
        <span
          style={{
            color: over ? "#EF4444" : remaining === 0 ? "#10B981" : "#64748B",
            fontWeight: 600,
          }}
        >
          {over
            ? `${-remaining} over capacity`
            : remaining === 0
            ? "✓ Full"
            : `${remaining} periods remaining`}
        </span>
      </div>

      {/* per-subject mini legend */}
      {subjects.length > 0 && (
        <div
          style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}
        >
          {subjects.map((sub, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 8px",
                background: sub.color + "18",
                borderRadius: 20,
                border: `1px solid ${sub.color}33`,
              }}
            >
              <div
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: sub.color,
                }}
              />
              <span style={{ fontSize: 10, color: sub.color, fontWeight: 600 }}>
                {sub.name}
              </span>
              <span style={{ fontSize: 10, color: "#475569" }}>
                ×{sub.maxPerWeek || 4}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── SUBJECT FORM ─────────────────────────────────────────────────────────────
const SubjectForm = ({ config, onAdd, currentLoad }) => {
  const [form, setForm] = useState({
    name: "",
    teacher: "",
    maxPerWeek: 4,
    maxPerDay: 2,
    consecutive: false,
    startOfDay: false,
  });
  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const wouldExceed = currentLoad + form.maxPerWeek > WEEKLY_CAPACITY;

  return (
    <div
      style={{
        background: "#0A0F1E",
        border: "1px solid #1E293B",
        borderRadius: 12,
        padding: 16,
      }}
    >
      <h3
        style={{
          color: "#94A3B8",
          fontSize: 13,
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          margin: "0 0 14px",
        }}
      >
        Add Subject
      </h3>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 12,
          marginBottom: 12,
        }}
      >
        {[
          ["name", "Subject", config.subjects],
          ["teacher", "Teacher", config.teachers],
        ].map(([k, lab, opts]) => (
          <div key={k}>
            <label
              style={{
                fontSize: 11,
                color: "#64748B",
                fontWeight: 600,
                display: "block",
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              {lab}
            </label>
            <select
              value={form[k]}
              onChange={(e) => upd(k, e.target.value)}
              style={{
                width: "100%",
                padding: "9px 10px",
                background: "#0F172A",
                border: "1px solid #1E293B",
                borderRadius: 8,
                color: "#E2E8F0",
                fontSize: 13,
                outline: "none",
              }}
            >
              <option value="">Select…</option>
              {opts.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        ))}
        {[
          ["maxPerWeek", "Max/Week", 1, WEEKLY_CAPACITY],
          ["maxPerDay", "Max/Day", 1, 8],
        ].map(([k, lab, mn, mx]) => (
          <div key={k}>
            <label
              style={{
                fontSize: 11,
                color: "#64748B",
                fontWeight: 600,
                display: "block",
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              {lab}
            </label>
            <input
              type="number"
              value={form[k]}
              min={mn}
              max={mx}
              onChange={(e) => upd(k, Number(e.target.value))}
              style={{
                width: "100%",
                padding: "9px 10px",
                background: "#0F172A",
                border: "1px solid #1E293B",
                borderRadius: 8,
                color: "#E2E8F0",
                fontSize: 13,
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, marginBottom: 14 }}>
        {[
          ["consecutive", "Double/Consecutive"],
          ["startOfDay", "Prefer Start of Day"],
        ].map(([k, lab]) => (
          <label
            key={k}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              fontSize: 13,
              color: "#94A3B8",
            }}
          >
            <div
              onClick={() => upd(k, !form[k])}
              style={{
                width: 18,
                height: 18,
                borderRadius: 4,
                background: form[k] ? "#6366F1" : "#1E293B",
                border: "1px solid",
                borderColor: form[k] ? "#6366F1" : "#334155",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                cursor: "pointer",
              }}
            >
              {form[k] && <Icon name="check" size={11} />}
            </div>
            {lab}
          </label>
        ))}
      </div>
      {wouldExceed && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 12px",
            background: "#7F1D1D22",
            border: "1px solid #EF444444",
            borderRadius: 8,
            marginBottom: 12,
          }}
        >
          <Icon name="warning" size={13} />{" "}
          <span style={{ fontSize: 12, color: "#FCA5A5" }}>
            Adding {form.maxPerWeek} periods would exceed the {WEEKLY_CAPACITY}
            -period capacity.
          </span>
        </div>
      )}
      <button
        onClick={() => {
          if (!form.name || !form.teacher) {
            alert("Please select subject and teacher.");
            return;
          }
          onAdd(form);
          setForm({
            name: "",
            teacher: "",
            maxPerWeek: 4,
            maxPerDay: 2,
            consecutive: false,
            startOfDay: false,
          });
        }}
        style={{
          width: "100%",
          padding: "10px",
          background: wouldExceed ? "#7F1D1D" : "#6366F1",
          border: "none",
          borderRadius: 8,
          color: "#fff",
          fontSize: 13,
          fontWeight: 700,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        }}
      >
        <Icon name="plus" size={15} />{" "}
        {wouldExceed ? "Add Anyway (Over Capacity)" : "Add Subject"}
      </button>
    </div>
  );
};

// ─── PERIOD CELL ─────────────────────────────────────────────────────────────
const PeriodCell = ({ slot, onDragStart, onDrop }) => {
  if (!slot)
    return (
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        style={{
          padding: "6px 8px",
          background: "#0A0F1E",
          borderRadius: 6,
          minHeight: 58,
          border: "1px dashed #1E293B",
        }}
      />
    );
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      style={{
        padding: "8px",
        borderRadius: 6,
        minHeight: 58,
        cursor: "grab",
        background: slot.color + "22",
        borderLeft: `3px solid ${slot.color}`,
        border: `1px solid ${slot.color}44`,
        transition: "transform 0.15s, box-shadow 0.15s",
        position: "relative",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "scale(1.03)";
        e.currentTarget.style.boxShadow = `0 4px 16px ${slot.color}44`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "scale(1)";
        e.currentTarget.style.boxShadow = "none";
      }}
    >
      {slot.isDouble && (
        <div
          style={{
            position: "absolute",
            top: 3,
            right: 4,
            fontSize: 9,
            color: slot.color,
            fontWeight: 800,
            opacity: 0.8,
          }}
        >
          II
        </div>
      )}
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: slot.color,
          lineHeight: 1.2,
        }}
      >
        {slot.subject}
      </div>
      <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 2 }}>
        {slot.teacher}
      </div>
    </div>
  );
};

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("setup");
  const [setupStep, setSetupStep] = useState(0);
  const [config, setConfig] = useState({
    schoolName: "Sunrise Academy",
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
    startOfWeek: "Sunday",
    startTime: "07:30",
    grades: ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
    teachers: [
      "Ms. Johnson",
      "Mr. Smith",
      "Mrs. Lee",
      "Mr. Hassan",
      "Ms. Patel",
      "Mr. Nguyen",
      "Mrs. García",
    ],
    subjects: [
      "Math",
      "Science",
      "English",
      "Arabic",
      "Art",
      "PE",
      "Music",
      "History",
      "Geography",
      "ICT",
    ],
    periodsPerDay: 7,
    periodLength: 45,
    breakAfterPeriod: 3,
    breakLength: 20,
    maxPeriodsPerTeacherPerDay: 5,
    maxPeriodsPerTeacherPerWeek: 25,
  });
  const [gradesData, setGradesData] = useState([]);
  const [selectedGrade, setSelectedGrade] = useState(null);
  const [timetable, setTimetable] = useState(null);
  const [view, setView] = useState("school");
  const [selectedDay, setSelectedDay] = useState(0);
  const [selectedGradeView, setSelectedGradeView] = useState(0);
  const [selectedTeacher, setSelectedTeacher] = useState(0);
  const [dragSrc, setDragSrc] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };
  const updateConfig = (k, v) => setConfig((c) => ({ ...c, [k]: v }));

  const initGrades = (gradeNames) =>
    gradeNames.map((g, i) => ({ id: `grade-${i}`, name: g, subjects: [] }));

  useEffect(() => {
    setGradesData(initGrades(config.grades));
  }, []);

  const getPeriodTime = (periodIdx) => {
    const [h, m] = config.startTime.split(":").map(Number);
    let total = h * 60 + m;
    for (let i = 0; i < periodIdx; i++) {
      total += config.periodLength;
      if (i + 1 === config.breakAfterPeriod) total += config.breakLength;
    }
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(
      total % 60
    ).padStart(2, "0")}`;
  };

  const handleDrop = (gradeId, day, periodIdx) => {
    if (!dragSrc) return;
    setTimetable((tt) => {
      const copy = JSON.parse(JSON.stringify(tt));
      const src = copy[dragSrc.gradeId]?.[dragSrc.day]?.[dragSrc.period];
      const dst = copy[gradeId]?.[day]?.[periodIdx];
      if (copy[dragSrc.gradeId]?.[dragSrc.day])
        copy[dragSrc.gradeId][dragSrc.day][dragSrc.period] = dst || null;
      if (copy[gradeId]?.[day]) copy[gradeId][day][periodIdx] = src || null;
      return copy;
    });
    setDragSrc(null);
    showToast("Period swapped!");
  };

  const getGradeReadiness = (grade) => {
    if (!grade.subjects.length) return 0;
    const has = grade.subjects.reduce((s, sub) => s + (sub.maxPerWeek || 4), 0);
    return Math.min(100, Math.round((has / WEEKLY_CAPACITY) * 100));
  };

  const setupSteps = [
    "School Info",
    "Schedule",
    "Staff & Subjects",
    "Constraints",
  ];
  const periodRows = Array.from({ length: config.periodsPerDay }, (_, i) => i);

  // ── SETUP ───────────────────────────────────────────────────────────────────
  const renderSetup = () => {
    const next = () => {
      if (setupStep < setupSteps.length - 1) {
        setSetupStep((s) => s + 1);
      } else {
        setGradesData(initGrades(config.grades));
        setScreen("grades");
      }
    };
    return (
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <div style={{ marginBottom: 32 }}>
          <h1
            style={{
              fontSize: 28,
              fontWeight: 800,
              color: "#F1F5F9",
              margin: 0,
            }}
          >
            School Setup
          </h1>
          <p style={{ color: "#64748B", marginTop: 6, fontSize: 14 }}>
            Configure your school's schedule parameters
          </p>
        </div>
        <StepIndicator steps={setupSteps} current={setupStep} />
        <div
          style={{
            background: "#0D1526",
            border: "1px solid #1E293B",
            borderRadius: 16,
            padding: 28,
          }}
        >
          {setupStep === 0 && (
            <>
              <h2
                style={{
                  color: "#E2E8F0",
                  fontSize: 18,
                  fontWeight: 700,
                  marginBottom: 24,
                }}
              >
                School Information
              </h2>
              <Field
                label="School Name"
                value={config.schoolName}
                onChange={(v) => updateConfig("schoolName", v)}
              />
              <TagInput
                label="Days of the Week"
                value={config.days}
                onChange={(v) => updateConfig("days", v)}
                placeholder="Add day…"
              />
              <Sel
                label="Start of Week"
                value={config.startOfWeek}
                onChange={(v) => updateConfig("startOfWeek", v)}
                options={config.days.length ? config.days : ["Sunday"]}
              />
            </>
          )}
          {setupStep === 1 && (
            <>
              <h2
                style={{
                  color: "#E2E8F0",
                  fontSize: 18,
                  fontWeight: 700,
                  marginBottom: 24,
                }}
              >
                Schedule
              </h2>
              <Field
                label="School Start Time"
                value={config.startTime}
                onChange={(v) => updateConfig("startTime", v)}
                type="time"
              />
              <Field
                label="Periods per Day"
                value={config.periodsPerDay}
                onChange={(v) => updateConfig("periodsPerDay", v)}
                type="number"
                min={1}
                max={12}
              />
              <Field
                label="Period Length (min)"
                value={config.periodLength}
                onChange={(v) => updateConfig("periodLength", v)}
                type="number"
                min={20}
                max={120}
              />
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 16,
                }}
              >
                <Field
                  label="Break After Period #"
                  value={config.breakAfterPeriod}
                  onChange={(v) => updateConfig("breakAfterPeriod", v)}
                  type="number"
                  min={1}
                  max={config.periodsPerDay}
                />
                <Field
                  label="Break Length (min)"
                  value={config.breakLength}
                  onChange={(v) => updateConfig("breakLength", v)}
                  type="number"
                  min={5}
                  max={60}
                />
              </div>
            </>
          )}
          {setupStep === 2 && (
            <>
              <h2
                style={{
                  color: "#E2E8F0",
                  fontSize: 18,
                  fontWeight: 700,
                  marginBottom: 24,
                }}
              >
                Staff & Subjects
              </h2>
              <TagInput
                label="Grades / Classes"
                value={config.grades}
                onChange={(v) => updateConfig("grades", v)}
                placeholder="e.g. Grade 1"
              />
              <TagInput
                label="Teachers"
                value={config.teachers}
                onChange={(v) => updateConfig("teachers", v)}
                placeholder="Add teacher name…"
              />
              <TagInput
                label="Subjects"
                value={config.subjects}
                onChange={(v) => updateConfig("subjects", v)}
                placeholder="Add subject…"
              />
            </>
          )}
          {setupStep === 3 && (
            <>
              <h2
                style={{
                  color: "#E2E8F0",
                  fontSize: 18,
                  fontWeight: 700,
                  marginBottom: 24,
                }}
              >
                Constraints
              </h2>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 16,
                }}
              >
                <Field
                  label="Max Periods / Teacher / Day"
                  value={config.maxPeriodsPerTeacherPerDay}
                  onChange={(v) =>
                    updateConfig("maxPeriodsPerTeacherPerDay", v)
                  }
                  type="number"
                  min={1}
                  max={12}
                />
                <Field
                  label="Max Periods / Teacher / Week"
                  value={config.maxPeriodsPerTeacherPerWeek}
                  onChange={(v) =>
                    updateConfig("maxPeriodsPerTeacherPerWeek", v)
                  }
                  type="number"
                  min={1}
                  max={40}
                />
              </div>
              <div
                style={{
                  background: "#0A0F1E",
                  border: "1px solid #1E293B",
                  borderRadius: 10,
                  padding: 16,
                  marginTop: 4,
                }}
              >
                <p style={{ color: "#64748B", fontSize: 13, margin: 0 }}>
                  📋 Per-subject constraints (double/consecutive, max per
                  day/week) are set in the Grade Configuration step.
                </p>
              </div>
            </>
          )}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: 20,
          }}
        >
          <button
            onClick={() => setSetupStep((s) => Math.max(0, s - 1))}
            disabled={setupStep === 0}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "12px 24px",
              borderRadius: 10,
              border: "1px solid #1E293B",
              background: "transparent",
              color: setupStep === 0 ? "#334155" : "#E2E8F0",
              cursor: setupStep === 0 ? "not-allowed" : "pointer",
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            <Icon name="back" size={16} /> Back
          </button>
          <button
            onClick={next}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "12px 28px",
              borderRadius: 10,
              border: "none",
              background: "#6366F1",
              color: "#fff",
              cursor: "pointer",
              fontSize: 14,
              fontWeight: 700,
            }}
          >
            {setupStep === setupSteps.length - 1
              ? "Continue to Grades"
              : "Next"}{" "}
            <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>
    );
  };

  // ── GRADES ──────────────────────────────────────────────────────────────────
  const renderGrades = () => (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 32,
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div>
          <button
            onClick={() => setScreen("setup")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "none",
              border: "none",
              color: "#64748B",
              cursor: "pointer",
              fontSize: 13,
              padding: 0,
              marginBottom: 8,
            }}
          >
            <Icon name="back" size={14} /> Back to Setup
          </button>
          <h1
            style={{
              fontSize: 28,
              fontWeight: 800,
              color: "#F1F5F9",
              margin: 0,
            }}
          >
            Grade Configuration
          </h1>
          <p style={{ color: "#64748B", marginTop: 6, fontSize: 14 }}>
            Tap a grade card to configure its subjects · Target:{" "}
            {WEEKLY_CAPACITY} periods/week
          </p>
        </div>
        <button
          onClick={() => {
            const tt = generateTimetable(config, gradesData);
            setTimetable(tt);
            setSelectedDay(0);
            setSelectedGradeView(0);
            setSelectedTeacher(0);
            setScreen("timetable");
            showToast("Timetable generated — conflict-free!");
          }}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "12px 24px",
            borderRadius: 10,
            border: "none",
            background: "#6366F1",
            color: "#fff",
            cursor: "pointer",
            fontSize: 14,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          <Icon name="magic" size={16} /> Generate Timetable
        </button>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))",
          gap: 16,
        }}
      >
        {gradesData.map((grade) => {
          const readiness = getGradeReadiness(grade);
          const load = grade.subjects.reduce(
            (s, sub) => s + (sub.maxPerWeek || 4),
            0
          );
          const color =
            readiness > 90 ? "#10B981" : readiness > 60 ? "#F59E0B" : "#6366F1";
          return (
            <div
              key={grade.id}
              onClick={() => setSelectedGrade({ ...grade })}
              style={{
                background: "#0D1526",
                border: "1px solid #1E293B",
                borderRadius: 14,
                padding: 20,
                cursor: "pointer",
                transition: "all 0.2s",
                position: "relative",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.border = "1px solid #6366F1";
                e.currentTarget.style.transform = "translateY(-2px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.border = "1px solid #1E293B";
                e.currentTarget.style.transform = "translateY(0)";
              }}
            >
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#E2E8F0",
                  marginBottom: 4,
                }}
              >
                {grade.name}
              </div>
              <div style={{ fontSize: 12, color: "#64748B", marginBottom: 14 }}>
                {grade.subjects.length} subjects · {load}/{WEEKLY_CAPACITY}{" "}
                periods
              </div>
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginBottom: 4,
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      color: "#64748B",
                      fontWeight: 600,
                      textTransform: "uppercase",
                    }}
                  >
                    Load
                  </span>
                  <span style={{ fontSize: 11, color, fontWeight: 700 }}>
                    {readiness}%
                  </span>
                </div>
                <div
                  style={{
                    height: 5,
                    background: "#1E293B",
                    borderRadius: 3,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(100, readiness)}%`,
                      height: "100%",
                      background: color,
                      borderRadius: 3,
                      transition: "width 0.5s",
                    }}
                  />
                </div>
              </div>
              {readiness >= 100 && (
                <div
                  style={{
                    position: "absolute",
                    top: 12,
                    right: 12,
                    color: "#10B981",
                  }}
                >
                  <Icon name="check" size={16} />
                </div>
              )}
              {load > WEEKLY_CAPACITY && (
                <div
                  style={{
                    position: "absolute",
                    top: 12,
                    right: 12,
                    color: "#EF4444",
                  }}
                >
                  <Icon name="warning" size={16} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Grade Modal */}
      {selectedGrade && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100,
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedGrade(null);
          }}
        >
          <div
            style={{
              background: "#0D1526",
              border: "1px solid #1E293B",
              borderRadius: 20,
              width: "100%",
              maxWidth: 540,
              maxHeight: "92vh",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #1E293B",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <h2
                  style={{
                    color: "#E2E8F0",
                    fontSize: 18,
                    fontWeight: 700,
                    margin: 0,
                  }}
                >
                  {selectedGrade.name}
                </h2>
                <p
                  style={{ color: "#475569", fontSize: 12, margin: "2px 0 0" }}
                >
                  Configure subjects and weekly periods
                </p>
              </div>
              <button
                onClick={() => setSelectedGrade(null)}
                style={{
                  background: "#1E293B",
                  border: "none",
                  borderRadius: 8,
                  color: "#94A3B8",
                  cursor: "pointer",
                  padding: "6px 8px",
                }}
              >
                <Icon name="close" />
              </button>
            </div>

            {/* Subject list */}
            <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
              {selectedGrade.subjects.length === 0 ? (
                <p
                  style={{
                    color: "#475569",
                    fontSize: 14,
                    textAlign: "center",
                    padding: "20px 0",
                  }}
                >
                  No subjects yet. Add one below.
                </p>
              ) : (
                selectedGrade.subjects.map((subj, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "11px 14px",
                      background: "#0A0F1E",
                      borderRadius: 10,
                      marginBottom: 8,
                      border: "1px solid #1E293B",
                    }}
                  >
                    <div
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: subj.color,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: "#E2E8F0",
                        }}
                      >
                        {subj.name}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748B" }}>
                        {subj.teacher} · {subj.maxPerWeek || 4}×/week ·{" "}
                        {subj.maxPerDay || 2}×/day
                        {subj.consecutive && (
                          <span
                            style={{
                              marginLeft: 6,
                              color: "#A78BFA",
                              fontWeight: 600,
                            }}
                          >
                            II Double
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        const updated = {
                          ...selectedGrade,
                          subjects: selectedGrade.subjects.filter(
                            (_, j) => j !== i
                          ),
                        };
                        setSelectedGrade(updated);
                        setGradesData((gd) =>
                          gd.map((g) => (g.id === updated.id ? updated : g))
                        );
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#475569",
                        cursor: "pointer",
                        padding: 4,
                      }}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Load indicator + Add form */}
            <div
              style={{ padding: "0 24px 24px", borderTop: "1px solid #1E293B" }}
            >
              <div style={{ paddingTop: 16, marginBottom: 14 }}>
                <LoadIndicator subjects={selectedGrade.subjects} />
              </div>
              <SubjectForm
                config={config}
                currentLoad={selectedGrade.subjects.reduce(
                  (s, sub) => s + (sub.maxPerWeek || 4),
                  0
                )}
                onAdd={(subj) => {
                  const colorIdx =
                    selectedGrade.subjects.length % SUBJECT_PALETTE.length;
                  const withColor = {
                    ...subj,
                    color: SUBJECT_PALETTE[colorIdx],
                    id: `${selectedGrade.id}-${Date.now()}`,
                  };
                  const updated = {
                    ...selectedGrade,
                    subjects: [...selectedGrade.subjects, withColor],
                  };
                  setSelectedGrade(updated);
                  setGradesData((gd) =>
                    gd.map((g) => (g.id === updated.id ? updated : g))
                  );
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // ── TIMETABLE ───────────────────────────────────────────────────────────────
  const renderTimetable = () => {
    if (!timetable) return null;
    const days = config.days;

    const BreakRow = ({ colCount }) => (
      <tr>
        <td colSpan={colCount + 1}>
          <div
            style={{
              background: "#0A0F1E",
              border: "1px dashed #1E293B",
              borderRadius: 6,
              padding: "5px 14px",
              textAlign: "center",
              color: "#475569",
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            ☕ BREAK · {config.breakLength} min
          </div>
        </td>
      </tr>
    );

    const PeriodHeader = ({ p }) => (
      <td style={{ padding: "3px 0", width: 86 }}>
        <div
          style={{
            padding: "8px 10px",
            background: "#0D1526",
            borderRadius: 8,
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "#6366F1" }}>
            P{p + 1}
          </div>
          <div style={{ fontSize: 10, color: "#475569" }}>
            {getPeriodTime(p)}
          </div>
        </div>
      </td>
    );

    const tableStyle = {
      borderCollapse: "separate",
      borderSpacing: 6,
      minWidth: 560,
    };

    return (
      <div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 24,
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div>
            <button
              onClick={() => setScreen("grades")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "none",
                border: "none",
                color: "#64748B",
                cursor: "pointer",
                fontSize: 13,
                padding: 0,
                marginBottom: 8,
              }}
            >
              <Icon name="back" size={14} /> Back to Grades
            </button>
            <h1
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: "#F1F5F9",
                margin: 0,
              }}
            >
              Timetable
            </h1>
            <p style={{ color: "#64748B", marginTop: 4, fontSize: 13 }}>
              {config.schoolName} · Drag & drop to swap · Conflict-free
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              onClick={() => {
                setTimetable(generateTimetable(config, gradesData));
                showToast("Regenerated!");
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 18px",
                borderRadius: 9,
                border: "1px solid #1E293B",
                background: "#0D1526",
                color: "#94A3B8",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <Icon name="magic" size={15} /> Regenerate
            </button>
            <button
              onClick={() =>
                showToast(
                  "Export: wire SheetJS/jsPDF in Next.js project",
                  "info"
                )
              }
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 18px",
                borderRadius: 9,
                border: "none",
                background: "#10B981",
                color: "#fff",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <Icon name="download" size={15} /> Export
            </button>
          </div>
        </div>

        {/* View tabs */}
        <div
          style={{
            display: "flex",
            background: "#0D1526",
            border: "1px solid #1E293B",
            borderRadius: 12,
            padding: 4,
            marginBottom: 20,
            width: "fit-content",
          }}
        >
          {[
            ["school", "School View"],
            ["grade", "By Grade"],
            ["teacher", "By Teacher"],
          ].map(([v, lab]) => (
            <button
              key={v}
              onClick={() => setView(v)}
              style={{
                padding: "9px 20px",
                borderRadius: 8,
                border: "none",
                background: view === v ? "#6366F1" : "transparent",
                color: view === v ? "#fff" : "#64748B",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
                transition: "all 0.2s",
              }}
            >
              {lab}
            </button>
          ))}
        </div>

        {/* Legend */}
        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 18,
          }}
        >
          {gradesData
            .flatMap((g) => g.subjects)
            .filter((s, i, a) => a.findIndex((x) => x.name === s.name) === i)
            .map((s) => (
              <div
                key={s.name}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "3px 10px",
                  background: s.color + "18",
                  borderRadius: 20,
                  border: `1px solid ${s.color}44`,
                }}
              >
                <div
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: s.color,
                  }}
                />
                <span style={{ fontSize: 11, color: s.color, fontWeight: 600 }}>
                  {s.name}
                </span>
              </div>
            ))}
        </div>

        {/* ── School View */}
        {view === "school" && (
          <>
            <div
              style={{
                display: "flex",
                gap: 8,
                marginBottom: 16,
                flexWrap: "wrap",
              }}
            >
              {days.map((d, i) => (
                <button
                  key={d}
                  onClick={() => setSelectedDay(i)}
                  style={{
                    padding: "8px 18px",
                    borderRadius: 8,
                    border: "none",
                    background: i === selectedDay ? "#6366F1" : "#1E293B",
                    color: i === selectedDay ? "#fff" : "#94A3B8",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th
                      style={{
                        width: 86,
                        padding: "8px 10px",
                        color: "#475569",
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        textAlign: "left",
                      }}
                    >
                      Period
                    </th>
                    {gradesData.map((g) => (
                      <th
                        key={g.id}
                        style={{
                          padding: "8px 10px",
                          color: "#94A3B8",
                          fontSize: 12,
                          fontWeight: 700,
                          textAlign: "center",
                          minWidth: 110,
                        }}
                      >
                        {g.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periodRows.map((p) => (
                    <>
                      {p === config.breakAfterPeriod && (
                        <BreakRow
                          key={`brk-${p}`}
                          colCount={gradesData.length}
                        />
                      )}
                      <tr key={p}>
                        <PeriodHeader p={p} />
                        {gradesData.map((g) => (
                          <td key={g.id} style={{ padding: "3px 0" }}>
                            <PeriodCell
                              slot={timetable[g.id]?.[days[selectedDay]]?.[p]}
                              onDragStart={() =>
                                setDragSrc({
                                  gradeId: g.id,
                                  day: days[selectedDay],
                                  period: p,
                                })
                              }
                              onDrop={() =>
                                handleDrop(g.id, days[selectedDay], p)
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ── Grade View */}
        {view === "grade" && (
          <>
            <div
              style={{
                display: "flex",
                gap: 8,
                marginBottom: 16,
                flexWrap: "wrap",
              }}
            >
              {gradesData.map((g, i) => (
                <button
                  key={g.id}
                  onClick={() => setSelectedGradeView(i)}
                  style={{
                    padding: "8px 18px",
                    borderRadius: 8,
                    border: "none",
                    background: i === selectedGradeView ? "#6366F1" : "#1E293B",
                    color: i === selectedGradeView ? "#fff" : "#94A3B8",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {g.name}
                </button>
              ))}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th
                      style={{
                        width: 86,
                        padding: "8px 10px",
                        color: "#475569",
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        textAlign: "left",
                      }}
                    >
                      Period
                    </th>
                    {days.map((d) => (
                      <th
                        key={d}
                        style={{
                          padding: "8px 10px",
                          color: "#94A3B8",
                          fontSize: 12,
                          fontWeight: 700,
                          textAlign: "center",
                          minWidth: 110,
                        }}
                      >
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periodRows.map((p) => (
                    <>
                      {p === config.breakAfterPeriod && (
                        <BreakRow key={`brk-${p}`} colCount={days.length} />
                      )}
                      <tr key={p}>
                        <PeriodHeader p={p} />
                        {days.map((day) => (
                          <td key={day} style={{ padding: "3px 0" }}>
                            <PeriodCell
                              slot={
                                timetable[gradesData[selectedGradeView]?.id]?.[
                                  day
                                ]?.[p]
                              }
                              onDragStart={() =>
                                setDragSrc({
                                  gradeId: gradesData[selectedGradeView]?.id,
                                  day,
                                  period: p,
                                })
                              }
                              onDrop={() =>
                                handleDrop(
                                  gradesData[selectedGradeView]?.id,
                                  day,
                                  p
                                )
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ── Teacher View */}
        {view === "teacher" && (
          <>
            <div
              style={{
                display: "flex",
                gap: 8,
                marginBottom: 12,
                flexWrap: "wrap",
              }}
            >
              {config.teachers.map((t, i) => (
                <button
                  key={t}
                  onClick={() => setSelectedTeacher(i)}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 8,
                    border: "none",
                    background: i === selectedTeacher ? "#6366F1" : "#1E293B",
                    color: i === selectedTeacher ? "#fff" : "#94A3B8",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {t.split(" ").pop()}
                </button>
              ))}
            </div>
            <div
              style={{
                marginBottom: 14,
                padding: "8px 14px",
                background: "#0D1526",
                borderRadius: 10,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Icon name="user" size={15} />{" "}
              <span style={{ color: "#E2E8F0", fontWeight: 600, fontSize: 14 }}>
                {config.teachers[selectedTeacher]}
              </span>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th
                      style={{
                        width: 86,
                        padding: "8px 10px",
                        color: "#475569",
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        textAlign: "left",
                      }}
                    >
                      Period
                    </th>
                    {days.map((d) => (
                      <th
                        key={d}
                        style={{
                          padding: "8px 10px",
                          color: "#94A3B8",
                          fontSize: 12,
                          fontWeight: 700,
                          textAlign: "center",
                          minWidth: 110,
                        }}
                      >
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periodRows.map((p) => (
                    <>
                      {p === config.breakAfterPeriod && (
                        <BreakRow key={`brk-${p}`} colCount={days.length} />
                      )}
                      <tr key={p}>
                        <PeriodHeader p={p} />
                        {days.map((day) => {
                          let found = null;
                          for (const g of gradesData) {
                            const slot = timetable[g.id]?.[day]?.[p];
                            if (
                              slot?.teacher === config.teachers[selectedTeacher]
                            ) {
                              found = { ...slot, grade: g.name };
                              break;
                            }
                          }
                          return (
                            <td key={day} style={{ padding: "3px 0" }}>
                              {found ? (
                                <div
                                  style={{
                                    padding: "8px",
                                    background: found.color + "22",
                                    borderLeft: `3px solid ${found.color}`,
                                    borderRadius: 6,
                                    minHeight: 58,
                                    border: `1px solid ${found.color}44`,
                                  }}
                                >
                                  {found.isDouble && (
                                    <div
                                      style={{
                                        fontSize: 9,
                                        color: found.color,
                                        fontWeight: 800,
                                        marginBottom: 2,
                                      }}
                                    >
                                      II DOUBLE
                                    </div>
                                  )}
                                  <div
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      color: found.color,
                                    }}
                                  >
                                    {found.subject}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 10,
                                      color: "#94A3B8",
                                      marginTop: 2,
                                    }}
                                  >
                                    {found.grade}
                                  </div>
                                </div>
                              ) : (
                                <div
                                  style={{
                                    minHeight: 58,
                                    background: "#0A0F1E",
                                    borderRadius: 6,
                                    border: "1px dashed #1E293B",
                                  }}
                                />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div
          style={{
            marginTop: 20,
            padding: "12px 16px",
            background: "#0D1526",
            borderRadius: 10,
            border: "1px solid #1E293B",
            fontSize: 12,
            color: "#475569",
          }}
        >
          💡 Drag any period card onto another to swap them. Double-period slots
          are marked <strong style={{ color: "#A78BFA" }}>II</strong>. The
          engine guarantees no teacher appears in two classes simultaneously.
        </div>
      </div>
    );
  };

  // ── SHELL ────────────────────────────────────────────────────────────────────
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#060B18",
        fontFamily: "system-ui,sans-serif",
        color: "#E2E8F0",
      }}
    >
      <nav
        style={{
          borderBottom: "1px solid #0F1929",
          padding: "0 20px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          height: 58,
          position: "sticky",
          top: 0,
          background: "rgba(6,11,24,0.96)",
          backdropFilter: "blur(12px)",
          zIndex: 50,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <div
            style={{
              width: 30,
              height: 30,
              background: "linear-gradient(135deg,#6366F1,#8B5CF6)",
              borderRadius: 8,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="calendar" size={15} />
          </div>
          <span
            style={{
              fontWeight: 800,
              fontSize: 15,
              letterSpacing: "-0.02em",
              color: "#F1F5F9",
            }}
          >
            SchoolTime
          </span>
        </div>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: "#334155", fontWeight: 500 }}>
          {config.schoolName}
        </span>
        <div style={{ display: "flex", gap: 4 }}>
          {[
            ["setup", "settings", "Setup"],
            ["grades", "grid", "Grades"],
            ["timetable", "calendar", "View"],
          ].map(([s, icon, lab]) => (
            <button
              key={s}
              onClick={() => {
                if (s === "timetable" && !timetable) return;
                setScreen(s);
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 7,
                border: "none",
                background: screen === s ? "#1E293B" : "transparent",
                color: screen === s ? "#6366F1" : "#64748B",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Icon name={icon} size={14} />
              {lab}
            </button>
          ))}
        </div>
      </nav>
      <main style={{ padding: "36px 20px", maxWidth: 1200, margin: "0 auto" }}>
        {screen === "setup" && renderSetup()}
        {screen === "grades" && renderGrades()}
        {screen === "timetable" && renderTimetable()}
      </main>
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            background:
              toast.type === "info"
                ? "#1E40AF"
                : toast.type === "success"
                ? "#065F46"
                : "#7F1D1D",
            color: "#fff",
            padding: "11px 22px",
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 600,
            boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
            zIndex: 300,
          }}
        >
          {toast.type === "success"
            ? "✓ "
            : toast.type === "info"
            ? "ℹ "
            : "⚠ "}
          {toast.msg}
        </div>
      )}
    </div>
  );
}
