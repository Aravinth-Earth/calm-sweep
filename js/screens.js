            // Shared copy/format helpers for the round-break card, session
            // summary and local stats screens. Pure functions: they read the
            // language and session data, never invent values.

            function tpl(template, params) {
                if (typeof template !== "string") return "";
                return template.replace(/\{(\w+)\}/g, (_, key) => {
                    if (key.endsWith("_s")) {
                        const base = key.slice(0, -2);
                        if (state.language === "ta") return "";
                        return Number(params[base]) === 1 ? "" : "s";
                    }
                    const value = params[key];
                    return value === undefined || value === null
                        ? ""
                        : String(value);
                });
            }

            function fmtNumber(value) {
                const n = Math.max(0, Math.round(Number(value) || 0));
                return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
            }

            function fmtDuration(totalSeconds) {
                const sec = Math.max(0, Math.round(Number(totalSeconds)));
                if (!Number.isFinite(sec)) return "";
                const t = getLang();
                if (sec >= 3600) {
                    const h = Math.floor(sec / 3600);
                    const m = Math.floor((sec % 3600) / 60);
                    return `${h}${t.durHour} ${m}${t.durMin}`;
                }
                if (sec >= 60) {
                    const m = Math.floor(sec / 60);
                    const s = sec % 60;
                    return `${m}${t.durMin} ${s}${t.durSec}`;
                }
                return `${sec}${t.durSec}`;
            }

            // Accuracy is shown with two decimals (xx.yy%).
            function fmtPct2(accuracy) {
                const n = Number(accuracy);
                if (!Number.isFinite(n)) return "—";
                return `${(n * 100).toFixed(2)}%`;
            }

            // Pace: active seconds per target, two decimals.
            function fmtPace(seconds) {
                const n = Number(seconds);
                if (!Number.isFinite(n)) return "—";
                return `${n.toFixed(2)}s`;
            }

            function fmtSeconds1(seconds) {
                const n = Number(seconds);
                if (!Number.isFinite(n)) return "0.0";
                return Math.max(0, n).toFixed(1);
            }

            function screenLocale() {
                return state.language === "ta" ? "ta-IN" : "en-GB";
            }

            function formatDateShort(value) {
                const date = value instanceof Date ? value : new Date(value);
                if (Number.isNaN(date.getTime())) return "";
                return new Intl.DateTimeFormat(screenLocale(), {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                }).format(date);
            }

            function formatClockTime(date) {
                if (Number.isNaN(date.getTime())) return "";
                return new Intl.DateTimeFormat(screenLocale(), {
                    hour: "2-digit",
                    minute: "2-digit",
                    hourCycle: "h23",
                }).format(date);
            }

            function formatDayLabel(date, t) {
                const now = new Date();
                const dayStart = (d) =>
                    new Date(
                        d.getFullYear(),
                        d.getMonth(),
                        d.getDate(),
                    ).getTime();
                const diffDays = Math.round(
                    (dayStart(now) - dayStart(date)) / 86400000,
                );
                const sameYear = date.getFullYear() === now.getFullYear();
                const short = { day: "numeric", month: "short" };
                if (diffDays === 0 || diffDays === 1) {
                    const rel = diffDays === 0 ? t.today : t.yesterday;
                    const text = new Intl.DateTimeFormat(
                        screenLocale(),
                        sameYear ? short : { ...short, year: "numeric" },
                    ).format(date);
                    return `${rel} · ${text}`;
                }
                const full = {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                };
                if (!sameYear) full.year = "numeric";
                return new Intl.DateTimeFormat(screenLocale(), full).format(
                    date,
                );
            }

            function hasNumber(value) {
                return (
                    value !== null &&
                    value !== undefined &&
                    value !== "" &&
                    Number.isFinite(Number(value))
                );
            }

            function sessionFormatLabel(session, t) {
                if (!session) return "";
                if (
                    session.format === "timed" ||
                    session.format === "nonstop" ||
                    session.format === "classic"
                ) {
                    const label = formatLabelFor(session.format);
                    if (
                        session.format === "timed" &&
                        hasNumber(session.duration)
                    ) {
                        return `${label} · ${durationLabel(session.duration)}`;
                    }
                    return label;
                }
                return "";
            }

            function sessionModeLabel(session, t) {
                if (!session) return "";
                if (session.mode === "shape") return t.modeShape;
                if (session.mode === "color") return t.modeColor;
                return "";
            }

            function sessionDifficultyLabel(session, t) {
                if (!session || !session.difficulty) return "";
                return t[session.difficulty] || "";
            }

            // "reached level 43 · 7×7 grid" (or plain when the grid is unknown).
            function reachedLevelText(session) {
                const t = getLang();
                const reached = hasNumber(session.roundReached)
                    ? Math.max(1, Number(session.roundReached))
                    : null;
                if (reached === null) return "";
                const cols =
                    hasNumber(session.gridCols) && Number(session.gridCols) > 0
                        ? Number(session.gridCols)
                        : null;
                return cols
                    ? tpl(t.reachedLevel, { n: reached, cols })
                    : tpl(t.reachedLevelPlain, { n: reached });
            }

            // Which device records this session sets, compared with the
            // stats saved before it. Legacy history that lacks a metric never
            // produces a record claim.
            function computeRecordFlags(session, prev) {
                const flags = {};
                const plays = Number(prev && prev.plays) || 0;
                if (plays <= 0) return flags;

                if (
                    hasNumber(session.accuracy) &&
                    hasNumber(prev.bestAccuracy) &&
                    Number(session.accuracy) > Number(prev.bestAccuracy)
                ) {
                    flags.accuracy = true;
                }
                if (
                    hasNumber(session.avgPaceSeconds) &&
                    hasNumber(prev.lowestSessionPaceSeconds) &&
                    Number(session.avgPaceSeconds) <
                        Number(prev.lowestSessionPaceSeconds)
                ) {
                    flags.pace = true;
                }
                if (
                    hasNumber(session.timeLostSeconds) &&
                    hasNumber(prev.lowestTimeLostSeconds) &&
                    Number(session.timeLostSeconds) <
                        Number(prev.lowestTimeLostSeconds)
                ) {
                    flags.timeLost = true;
                }
                if (
                    hasNumber(session.roundsCleared) &&
                    Number(session.roundsCleared) > (Number(prev.bestRounds) || 0)
                ) {
                    flags.levels = true;
                }
                if (
                    hasNumber(session.elapsedSeconds) &&
                    hasNumber(prev.longestSessionSeconds) &&
                    Number(session.elapsedSeconds) >
                        Number(prev.longestSessionSeconds)
                ) {
                    flags.longest = true;
                }
                if (
                    hasNumber(session.bestFlowStreak) &&
                    hasNumber(prev.bestStreak) &&
                    Number(session.bestFlowStreak) > Number(prev.bestStreak)
                ) {
                    flags.streak = true;
                }

                // "Worst" records: honest, only against history that
                // actually stored the metric. A session with no taps is not
                // judged on accuracy.
                const taps =
                    (Number(session.hits) || 0) + (Number(session.wrong) || 0);
                if (
                    taps > 0 &&
                    hasNumber(session.accuracy) &&
                    hasNumber(prev.lowestAccuracy) &&
                    Number(session.accuracy) < Number(prev.lowestAccuracy)
                ) {
                    flags.worstAccuracy = true;
                }
                if (
                    hasNumber(session.avgPaceSeconds) &&
                    hasNumber(prev.highestSessionPaceSeconds) &&
                    Number(session.avgPaceSeconds) >
                        Number(prev.highestSessionPaceSeconds)
                ) {
                    flags.worstPace = true;
                }
                if (
                    hasNumber(session.timeLostSeconds) &&
                    hasNumber(prev.maxWrongTapsSession) &&
                    Number(session.timeLostSeconds) >
                        Number(prev.maxWrongTapsSession)
                ) {
                    flags.worstTimeLost = true;
                }
                return flags;
            }
