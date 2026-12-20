            function loadStats() {
                try {
                    const parsed = JSON.parse(
                        localStorage.getItem(STORAGE_KEY),
                    );
                    if (parsed && typeof parsed === "object") {
                        const byFormat =
                            parsed.byFormat && typeof parsed.byFormat === "object"
                                ? parsed.byFormat
                                : {};
                        if (Array.isArray(parsed.sessions)) {
                            return { ...parsed, byFormat };
                        }
                        return {
                            ...parsed,
                            byFormat,
                            sessions: [],
                        };
                    }
                } catch (_) {}
                return {
                    plays: 0,
                    bestScore: 0,
                    avgAccuracy: 0,
                    totalHits: 0,
                    bestAccuracy: 0,
                    bestRounds: 0,
                    totalRoundsCleared: 0,
                    lastPlayed: null,
                    byFormat: {},
                    sessions: [],
                };
            }

            function minDefined(current, value) {
                if (!hasNumber(value)) return current;
                const v = Number(value);
                if (!hasNumber(current)) return v;
                return Math.min(Number(current), v);
            }

            function maxDefined(current, value) {
                if (!hasNumber(value)) return current;
                const v = Number(value);
                if (!hasNumber(current)) return v;
                return Math.max(Number(current), v);
            }

            function loadBestMap() {
                try {
                    const parsed = JSON.parse(localStorage.getItem(BEST_KEY));
                    if (parsed && typeof parsed === "object") return parsed;
                } catch (_) {}
                return {};
            }

            // Best levels cleared, keyed per format and setup:
            // nonstop:grid:difficulty, timed:grid:difficulty:duration.
            function saveModeBest(session) {
                const format = gameFormat();
                if (format === "classic") return null;
                const best = loadBestMap();
                const key =
                    format === "timed"
                        ? `timed:${state.grid}:${state.difficulty}:${state.duration}`
                        : `nonstop:${state.grid}:${state.difficulty}`;
                const previous = Math.max(0, Number(best[key]) || 0);
                const value = Math.max(previous, session.roundsCleared);
                best[key] = value;
                try {
                    localStorage.setItem(BEST_KEY, JSON.stringify(best));
                } catch (_) {
                    if (typeof window.insights === "function")
                        window.insights("calm:save_failed", "modeBest");
                }
                return value;
            }

            function saveStats(session) {
                const stats = loadStats();
                const plays = (Number(stats.plays) || 0) + 1;
                const hits = Math.max(0, Number(session.hits) || 0);
                const wrong = Math.max(0, Number(session.wrong) || 0);
                const accuracy =
                    hits + wrong === 0 ? 0 : hits / (hits + wrong);
                const avgAccuracy =
                    ((Number(stats.avgAccuracy) || 0) *
                        (Number(stats.plays) || 0) +
                        accuracy) /
                    plays;
                const playedAt = new Date().toISOString();

                const row = {
                    playedAt,
                    score: session.score,
                    accuracy,
                    roundsCleared: session.roundsCleared,
                    roundReached: session.roundReached,
                    difficulty: state.difficulty,
                    grid: state.grid,
                    format: session.format || "classic",
                };
                if (hasNumber(session.duration)) {
                    row.duration = Number(session.duration);
                }
                // Additive, local-only session detail. Older rows simply do
                // not have these fields and are rendered without guesses.
                if (session.mode === "shape" || session.mode === "color") {
                    row.mode = session.mode;
                }
                if (typeof session.sound === "boolean") {
                    row.soundOn = session.sound;
                }
                if (
                    session.outcome === "cleared" ||
                    session.outcome === "timeout" ||
                    session.outcome === "ended"
                ) {
                    row.outcome = session.outcome;
                }
                row.hits = hits;
                row.wrong = wrong;
                [
                    "elapsedSeconds",
                    "timeSavedSeconds",
                    "avgPaceSeconds",
                    "bestLevelPaceSeconds",
                ].forEach((key) => {
                    if (hasNumber(session[key])) {
                        row[key] = Number(session[key]);
                    }
                });
                row.maxRoundWrong = Math.max(
                    0,
                    Math.round(Number(session.maxRoundWrong) || 0),
                );
                row.bestFlowStreak = Math.max(
                    0,
                    Math.round(Number(session.bestFlowStreak) || 0),
                );

                const elapsed = Math.max(
                    0,
                    Math.round(Number(session.elapsedSeconds) || 0),
                );
                const timeSaved = Math.max(
                    0,
                    Number(session.timeSavedSeconds) || 0,
                );

                const formatKey = session.format || "classic";
                const prevFormat = (stats.byFormat &&
                    stats.byFormat[formatKey]) || {
                    plays: 0,
                    bestScore: 0,
                    avgAccuracy: 0,
                    bestAccuracy: 0,
                    bestRounds: 0,
                    totalRoundsCleared: 0,
                };
                const formatPlays = (Number(prevFormat.plays) || 0) + 1;
                const nextFormat = {
                    plays: formatPlays,
                    bestScore: Math.max(
                        Number(prevFormat.bestScore) || 0,
                        Number(session.score) || 0,
                    ),
                    avgAccuracy:
                        ((Number(prevFormat.avgAccuracy) || 0) *
                            (Number(prevFormat.plays) || 0) +
                            accuracy) /
                        formatPlays,
                    bestAccuracy: Math.max(
                        Number(prevFormat.bestAccuracy) || 0,
                        accuracy,
                    ),
                    bestRounds: Math.max(
                        Number(prevFormat.bestRounds) || 0,
                        Number(session.roundsCleared) || 0,
                    ),
                    totalRoundsCleared:
                        (Number(prevFormat.totalRoundsCleared) || 0) +
                        (Number(session.roundsCleared) || 0),
                };
                const next = {
                    plays,
                    bestScore: Math.max(
                        Number(stats.bestScore) || 0,
                        Number(session.score) || 0,
                    ),
                    avgAccuracy,
                    totalHits: (Number(stats.totalHits) || 0) + hits,
                    bestAccuracy: Math.max(
                        Number(stats.bestAccuracy) || 0,
                        accuracy,
                    ),
                    bestRounds: Math.max(
                        Number(stats.bestRounds) || 0,
                        Number(session.roundsCleared) || 0,
                    ),
                    totalRoundsCleared:
                        (Number(stats.totalRoundsCleared) || 0) +
                        (Number(session.roundsCleared) || 0),
                    lastPlayed: playedAt,
                    byFormat: {
                        ...(stats.byFormat || {}),
                        [formatKey]: nextFormat,
                    },
                    sessions: [row, ...(stats.sessions || [])].slice(0, 25),

                    // Cumulative penalty / time / pace totals. They only
                    // include sessions saved with these fields.
                    totalWrongTaps: (Number(stats.totalWrongTaps) || 0) + wrong,
                    totalTimeSavedSeconds: Number(
                        ((Number(stats.totalTimeSavedSeconds) || 0) + timeSaved).toFixed(1),
                    ),
                    totalPlaySeconds:
                        (Number(stats.totalPlaySeconds) || 0) + elapsed,
                    timedHits: (Number(stats.timedHits) || 0) + hits,

                    // Sessions and levels run with sound on vs muted. Rows
                    // saved before the sound flag existed count in neither.
                    soundOnPlays:
                        (Number(stats.soundOnPlays) || 0) +
                        (row.soundOn === true ? 1 : 0),
                    soundOnLevels:
                        (Number(stats.soundOnLevels) || 0) +
                        (row.soundOn === true
                            ? Number(session.roundsCleared) || 0
                            : 0),
                    soundOffPlays:
                        (Number(stats.soundOffPlays) || 0) +
                        (row.soundOn === false ? 1 : 0),
                    soundOffLevels:
                        (Number(stats.soundOffLevels) || 0) +
                        (row.soundOn === false
                            ? Number(session.roundsCleared) || 0
                            : 0),

                    // Worst wrong-tap / time-lost records
                    maxWrongTapsSession: Math.max(
                        Number(stats.maxWrongTapsSession) || 0,
                        wrong,
                    ),
                    maxWrongTapsLevel: Math.max(
                        Number(stats.maxWrongTapsLevel) || 0,
                        row.maxRoundWrong,
                    ),

                    // Other records
                    longestSessionSeconds: Math.max(
                        Number(stats.longestSessionSeconds) || 0,
                        elapsed,
                    ),
                    bestStreak: Math.max(
                        Number(stats.bestStreak) || 0,
                        row.bestFlowStreak,
                    ),
                    bestPaceSeconds: minDefined(
                        stats.bestPaceSeconds,
                        session.bestLevelPaceSeconds,
                    ),
                    lowestSessionPaceSeconds: minDefined(
                        stats.lowestSessionPaceSeconds,
                        session.avgPaceSeconds,
                    ),
                    lowestTimeLostSeconds: minDefined(
                        stats.lowestTimeLostSeconds,
                        session.timeLostSeconds,
                    ),
                    lowestAccuracy:
                        hits + wrong > 0
                            ? minDefined(stats.lowestAccuracy, accuracy)
                            : stats.lowestAccuracy,
                    highestSessionPaceSeconds: maxDefined(
                        stats.highestSessionPaceSeconds,
                        session.avgPaceSeconds,
                    ),
                };

                // A failed write (quota, storage disabled) throws a DOMException;
                // the global err channel only reports its class, not that it was
                // this app's local stats write. Report the bounded cause and keep
                // the session's results screen reachable.
                try {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
                } catch (_) {
                    if (typeof window.insights === "function")
                        window.insights("calm:save_failed", "stats");
                }
                renderLifetimeStats();
            }

            function resetStats() {
                localStorage.removeItem(STORAGE_KEY);
                renderLifetimeStats();
            }

            function historyDayKey(date) {
                if (!date || Number.isNaN(date.getTime())) return "unknown";
                return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
            }

            function recordItem(label, value) {
                return `<div class="record-item">
            <div class="stat-label">${label}</div>
            <div class="record-value">${value}</div>
          </div>`;
            }

            function renderRecords(stats, t) {
                if (!els.statsRecords) return;
                const bestRounds = Number(stats.bestRounds) || 0;
                const wrong = (v) =>
                    hasNumber(v)
                        ? `${fmtNumber(v)} · ${fmtNumber(v)}s`
                        : "—";
                const items = [
                    recordItem(
                        t.recordsBestRun,
                        `${fmtNumber(bestRounds)} ${t.levelsUnit}`,
                    ),
                    recordItem(
                        t.recordsLongest,
                        hasNumber(stats.longestSessionSeconds)
                            ? fmtDuration(Number(stats.longestSessionSeconds))
                            : "—",
                    ),
                    recordItem(
                        t.recordsBestPace,
                        hasNumber(stats.bestPaceSeconds)
                            ? `${fmtPace(stats.bestPaceSeconds)}${t.paceUnit}`
                            : "—",
                    ),
                    recordItem(
                        t.recordsBestStreak,
                        hasNumber(stats.bestStreak)
                            ? `×${Math.max(0, Math.round(Number(stats.bestStreak)))}`
                            : "—",
                    ),
                    recordItem(
                        t.recordsBestAccuracy,
                        hasNumber(stats.bestAccuracy)
                            ? fmtPct2(stats.bestAccuracy)
                            : "—",
                    ),
                    recordItem(
                        t.recordsMostWrongSession,
                        wrong(stats.maxWrongTapsSession),
                    ),
                    recordItem(
                        t.recordsMostWrongLevel,
                        wrong(stats.maxWrongTapsLevel),
                    ),
                ];
                els.statsRecords.innerHTML = `
        <section class="records-card" aria-label="${t.recordsTitle}">
          <h3 class="records-title">${t.recordsTitle}</h3>
          <div class="records-grid">${items.join("")}</div>
        </section>`;
                els.statsRecords.hidden = false;
            }

            function renderSessionRow(session, t) {
                const date = new Date(session.playedAt);
                const valid = !Number.isNaN(date.getTime());
                const cleared = hasNumber(session.roundsCleared)
                    ? Math.max(0, Number(session.roundsCleared))
                    : null;
                const reached = hasNumber(session.roundReached)
                    ? Math.max(1, Number(session.roundReached))
                    : null;
                const hits = hasNumber(session.hits)
                    ? Math.max(0, Number(session.hits))
                    : null;
                const wrong = hasNumber(session.wrong)
                    ? Math.max(0, Number(session.wrong))
                    : null;
                const taps =
                    hits !== null && wrong !== null ? hits + wrong : null;
                const difficulty = sessionDifficultyLabel(session, t);
                const mode = sessionModeLabel(session, t);
                const format = sessionFormatLabel(session, t);

                const title =
                    cleared !== null && cleared > 0
                        ? tpl(t.levelsCountShort, { n: cleared, n_s: cleared })
                        : t.noLevelsCleared;

                const tags = [];
                if (difficulty) {
                    tags.push(`<span class="session-tag">${difficulty}</span>`);
                }
                if (format) {
                    tags.push(`<span class="session-tag">${format}</span>`);
                }
                if (mode) {
                    tags.push(`<span class="session-tag">${mode}</span>`);
                }
                if (hasNumber(session.grid)) {
                    tags.push(
                        `<span class="session-tag session-tag--plain">${Number(session.grid)}×${Number(session.grid)}</span>`,
                    );
                }
                if (hasNumber(session.elapsedSeconds)) {
                    tags.push(
                        `<span class="session-tag session-tag--plain">${fmtDuration(Number(session.elapsedSeconds))}</span>`,
                    );
                }

                const metrics = [];
                const showAccuracy =
                    hasNumber(session.accuracy) &&
                    (taps === null ? true : taps > 0);
                if (showAccuracy) {
                    metrics.push(
                        tpl(t.pctMatched, {
                            pct: (Number(session.accuracy) * 100).toFixed(2),
                        }),
                    );
                }
                if (hasNumber(session.avgPaceSeconds)) {
                    metrics.push(
                        tpl(t.rowPace, {
                            s: fmtPace(session.avgPaceSeconds),
                        }),
                    );
                }
                if (wrong !== null && wrong > 0) {
                    metrics.push(
                        tpl(t.rowLost, {
                            s: fmtNumber(wrong),
                            n: wrong,
                            n_s: wrong,
                        }),
                    );
                }

                const timeText = valid ? formatClockTime(date) : "";
                return `<li class="session-row">
            <div class="session-top">
              <span class="session-title">${title}</span>
              ${timeText ? `<time class="session-time" datetime="${date.toISOString()}">${timeText}</time>` : ""}
            </div>
            ${tags.length ? `<div class="session-tags">${tags.join("")}</div>` : ""}
            ${metrics.length ? `<p class="session-metrics">${metrics.join(" · ")}</p>` : ""}
          </li>`;
            }

            function renderStatsHistoryHtml(sessions, t) {
                const groups = [];
                const byKey = new Map();
                for (const session of sessions) {
                    const date = new Date(session.playedAt);
                    const key = historyDayKey(date);
                    let group = byKey.get(key);
                    if (!group) {
                        group = { key, date, items: [] };
                        byKey.set(key, group);
                        groups.push(group);
                    }
                    group.items.push(session);
                }

                let html = `<div class="history-head">
          <h3 class="history-title">${t.sessionHistory}</h3>
          <span class="history-count">${tpl(t.historyLatest, { n: sessions.length })}</span>
        </div>`;
                if (sessions.length >= 25) {
                    html += `<p class="history-note">${t.historyCap}</p>`;
                }
                html += groups
                    .map((group) => {
                        const valid = !Number.isNaN(group.date.getTime());
                        const dayLabel = valid
                            ? formatDayLabel(group.date, t)
                            : t.unknownDate;
                        const levels = group.items.reduce(
                            (sum, s) =>
                                sum +
                                (hasNumber(s.roundsCleared)
                                    ? Math.max(0, Number(s.roundsCleared))
                                    : 0),
                            0,
                        );
                        const rows = group.items
                            .map((session) => renderSessionRow(session, t))
                            .join("");
                        return `<section class="day-group" aria-label="${dayLabel}">
            <div class="day-head">
              <h4 class="day-title">${dayLabel}</h4>
              <span class="day-summary">${tpl(t.daySummary, {
                  n: group.items.length,
                  n_s: group.items.length,
                  levels,
                  levels_s: levels,
              })}</span>
            </div>
            <ul class="session-list">${rows}</ul>
          </section>`;
                    })
                    .join("");
                return html;
            }

            function renderLifetimeStats() {
                const stats = loadStats();
                const t = getLang();
                const sessions = Array.isArray(stats.sessions)
                    ? stats.sessions
                    : [];
                const empty = !(Number(stats.plays) > 0);
                if (els.statsNote) els.statsNote.hidden = empty;
                if (els.statsTotalsTitle) els.statsTotalsTitle.hidden = empty;

                if (els.statsRecords) {
                    if (empty) {
                        els.statsRecords.innerHTML = "";
                        els.statsRecords.hidden = true;
                    } else {
                        renderRecords(stats, t);
                    }
                }

                if (els.formatStats) {
                    const hasFormat = ["classic", "nonstop", "timed"].some(
                        (key) =>
                            Number(stats.byFormat?.[key]?.plays) > 0,
                    );
                    if (empty || !hasFormat) {
                        els.formatStats.innerHTML = "";
                        els.formatStats.hidden = true;
                        if (els.statsFormatTitle) {
                            els.statsFormatTitle.hidden = true;
                        }
                    } else {
                        els.formatStats.hidden = false;
                        if (els.statsFormatTitle) {
                            els.statsFormatTitle.hidden = false;
                        }
                        els.formatStats.innerHTML = [
                            "classic",
                            "nonstop",
                            "timed",
                        ]
                            .map((key) => {
                                const f = (stats.byFormat &&
                                    stats.byFormat[key]) || {
                                    plays: 0,
                                    bestRounds: 0,
                                    avgAccuracy: 0,
                                };
                                const plays = Number(f.plays) || 0;
                                const pct = (
                                    (Number(f.avgAccuracy) || 0) * 100
                                ).toFixed(2);
                                const sub = plays
                                    ? `${t.bestLevels} · ${tpl(t.formatPlaysSub, {
                                          n: plays,
                                          n_s: plays,
                                          pct,
                                      })}`
                                    : t.formatNoPlays;
                                return `
        <div class="stat">
          <div class="stat-label">${formatLabelFor(key)}</div>
          <div class="stat-value">${plays ? fmtNumber(f.bestRounds) : "—"}</div>
          <div class="stat-sub">${sub}</div>
        </div>
      `;
                            })
                            .join("");
                    }
                }

                if (els.soundStats) {
                    const onPlays = Number(stats.soundOnPlays) || 0;
                    const offPlays = Number(stats.soundOffPlays) || 0;
                    const onLevels = Number(stats.soundOnLevels) || 0;
                    const offLevels = Number(stats.soundOffLevels) || 0;
                    if (empty || onPlays + offPlays === 0) {
                        els.soundStats.innerHTML = "";
                        els.soundStats.hidden = true;
                        if (els.statsSoundTitle) {
                            els.statsSoundTitle.hidden = true;
                        }
                    } else {
                        els.soundStats.hidden = false;
                        if (els.statsSoundTitle) {
                            els.statsSoundTitle.hidden = false;
                        }
                        els.soundStats.innerHTML = [
                            [t.soundOnLabel, onPlays, onLevels],
                            [t.soundOffLabel, offPlays, offLevels],
                        ]
                            .map(
                                ([label, plays, levels]) => `
        <div class="stat">
          <div class="stat-label">${label}</div>
          <div class="stat-value">${fmtNumber(plays)}</div>
          <div class="stat-sub">${tpl(t.soundLevelsSub, {
              levels: fmtNumber(levels),
              levels_s: levels,
          })}</div>
        </div>
      `,
                            )
                            .join("");
                    }
                }

                if (els.lifetimeStats) {
                    if (empty) {
                        els.lifetimeStats.innerHTML = "";
                        els.lifetimeStats.hidden = true;
                    } else {
                        els.lifetimeStats.hidden = false;
                        const timedHits = Number(stats.timedHits) || 0;
                        const avgPace =
                            timedHits > 0 &&
                            hasNumber(stats.totalPlaySeconds)
                                ? Number(stats.totalPlaySeconds) / timedHits
                                : null;
                        const cards = [
                            [t.statsSessions, fmtNumber(stats.plays), ""],
                            [
                                t.levelsClearedTotal,
                                fmtNumber(stats.totalRoundsCleared),
                                "",
                            ],
                            [
                                t.totalTimePlayed,
                                hasNumber(stats.totalPlaySeconds)
                                    ? fmtDuration(Number(stats.totalPlaySeconds))
                                    : "—",
                                "",
                            ],
                            [
                                t.totalTimeSaved,
                                hasNumber(stats.totalTimeSavedSeconds)
                                    ? fmtDuration(
                                          Number(stats.totalTimeSavedSeconds),
                                      )
                                    : "—",
                                "",
                            ],
                            [
                                t.totalWrongTaps,
                                hasNumber(stats.totalWrongTaps)
                                    ? fmtNumber(stats.totalWrongTaps)
                                    : "—",
                                hasNumber(stats.totalWrongTaps)
                                    ? tpl(t.totalWrongSub, {
                                          s: fmtNumber(stats.totalWrongTaps),
                                      })
                                    : "",
                            ],
                            [
                                t.avgAccuracy,
                                fmtPct2(stats.avgAccuracy || 0),
                                "",
                            ],
                            [
                                t.avgPace,
                                avgPace !== null
                                    ? `${fmtPace(avgPace)}${t.paceUnit}`
                                    : "—",
                                "",
                            ],
                            [
                                t.lastPlayed,
                                stats.lastPlayed
                                    ? formatDateShort(stats.lastPlayed)
                                    : "—",
                                "",
                            ],
                        ];
                        els.lifetimeStats.innerHTML = cards
                            .map(
                                ([label, value, sub]) => `
        <div class="stat">
          <div class="stat-label">${label}</div>
          <div class="stat-value${String(value).length > 8 ? " stat-value--text" : ""}">${value}</div>
          ${sub ? `<div class="stat-sub">${sub}</div>` : ""}
        </div>
      `,
                            )
                            .join("");
                    }
                }

                if (els.statsHistory) {
                    els.statsHistory.hidden = false;
                    if (empty) {
                        els.statsHistory.innerHTML = `
        <div class="stats-empty">
          <p class="stats-empty-title">${t.statsEmptyTitle}</p>
          <p class="subtle">${t.statsEmptyBody}</p>
        </div>`;
                    } else if (!sessions.length) {
                        els.statsHistory.innerHTML = `<p class="subtle">${t.statsNoRows}</p>`;
                    } else {
                        els.statsHistory.innerHTML = renderStatsHistoryHtml(
                            sessions,
                            t,
                        );
                    }
                }
            }
