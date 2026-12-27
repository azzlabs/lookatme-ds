import {
  addDays,
  DAY_KEYS,
  ruleSegmentsOnDay,
  zonedParts,
  type ScheduleDto,
  type TimelineSegment,
} from '@lookatme/shared';
import { useState } from 'react';
import { cn } from '../../../lib/cn.js';
import { channelColor, minutesLabel } from './scheduleMeta.js';
import { t } from '../../../lib/i18n.js';

const HOUR_PX = 28;
const DAY_PX = 24 * HOUR_PX;

interface Block {
  rule: ScheduleDto;
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

/** Rule blocks in a day, placed side by side in lanes when they overlap. */
function layoutDay(rules: ScheduleDto[], date: string): Block[] {
  const pieces = rules
    .flatMap((rule) => ruleSegmentsOnDay(rule, date).map((s) => ({ rule, ...s })))
    .sort((a, b) => a.start - b.start || b.rule.priority - a.rule.priority);
  const laneEnds: number[] = [];
  const placed = pieces.map((p) => {
    let lane = laneEnds.findIndex((end) => end <= p.start);
    if (lane === -1) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = p.end;
    return { ...p, lane };
  });
  return placed.map((p) => ({ ...p, lanes: laneEnds.length }));
}

/** Spans of the effective timeline in a day (local minutes). */
function effectiveOnDay(timeline: TimelineSegment[], date: string, tz: string) {
  const out: { start: number; end: number; channelId: number | null; scheduleId: number | null }[] =
    [];
  for (const seg of timeline) {
    const a = zonedParts(seg.from, tz);
    const b = zonedParts(seg.to, tz);
    if (b.date < date || a.date > date) continue;
    const start = a.date < date ? 0 : a.minutes;
    const end = b.date > date ? 1440 : b.minutes;
    if (end > start) out.push({ start, end, channelId: seg.channelId, scheduleId: seg.scheduleId });
  }
  return out;
}

/**
 * Weekly calendar of a screen: rules as blocks colored by channel,
 * and a thin band to the right of each day with what actually goes on air.
 */
export function WeekCalendar({
  weekStart,
  today,
  tz,
  rules,
  timeline,
  channelNames,
  shadowed,
  readOnly,
  onCreate,
  onEdit,
}: {
  weekStart: string;
  today: string;
  tz: string;
  rules: ScheduleDto[];
  timeline: TimelineSegment[];
  channelNames: Map<number, string>;
  shadowed: Set<number>;
  readOnly: boolean;
  onCreate: (date: string, hour: number) => void;
  onEdit: (rule: ScheduleDto) => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const [now] = useState(() => zonedParts(Date.now(), tz));

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[760px]">
        <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-border text-center text-xs">
          <div />
          {days.map((d, i) => (
            <div key={d} className={cn('py-2', d === today && 'font-bold text-primary')}>
              <div className="uppercase">{t(`days.short.${DAY_KEYS[i]!}`)}</div>
              <div className="text-sm">
                {d.slice(8, 10)}/{d.slice(5, 7)}
              </div>
            </div>
          ))}
        </div>
        <div className="grid max-h-[560px] grid-cols-[3rem_repeat(7,minmax(0,1fr))] overflow-y-auto">
          <div className="relative" style={{ height: DAY_PX }}>
            {Array.from({ length: 24 }, (_, h) => (
              <div
                key={h}
                className="absolute right-1 -translate-y-1/2 text-[10px] text-gray-400"
                style={{ top: h * HOUR_PX }}
              >
                {h > 0 && `${String(h).padStart(2, '0')}:00`}
              </div>
            ))}
          </div>
          {days.map((date) => {
            const blocks = layoutDay(rules, date);
            const effective = effectiveOnDay(timeline, date, tz);
            return (
              <div
                key={date}
                className={cn(
                  'relative border-l border-border',
                  date === today && 'bg-primary/[0.03]',
                  !readOnly && 'cursor-cell',
                )}
                style={{
                  height: DAY_PX,
                  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, #eaecf4 ${HOUR_PX - 1}px, #eaecf4 ${HOUR_PX}px)`,
                }}
                onClick={(e) => {
                  if (readOnly || e.target !== e.currentTarget) return;
                  const y = e.nativeEvent.offsetY;
                  onCreate(date, Math.min(23, Math.max(0, Math.floor(y / HOUR_PX))));
                }}
              >
                {blocks.map((b, i) => {
                  const color = channelColor(b.rule.channel.id);
                  const width = `calc((100% - 10px) / ${b.lanes})`;
                  return (
                    <button
                      key={`${b.rule.id}-${i}`}
                      type="button"
                      onClick={() => onEdit(b.rule)}
                      title={t('schedules.blockTitle', {
                        name: b.rule.name || b.rule.channel.name,
                        from: minutesLabel(b.start),
                        to: minutesLabel(b.end),
                        priority: b.rule.priority,
                      })}
                      className={cn(
                        'absolute overflow-hidden rounded border px-1 py-0.5 text-left text-[11px] leading-tight text-white shadow-sm hover:z-10 hover:brightness-110',
                        !b.rule.isEnabled && 'opacity-40',
                        shadowed.has(b.rule.id) && 'border-dashed',
                      )}
                      style={{
                        top: (b.start / 60) * HOUR_PX,
                        height: Math.max(((b.end - b.start) / 60) * HOUR_PX - 1, 14),
                        left: `calc(${width} * ${b.lane})`,
                        width,
                        background: color,
                        borderColor: 'rgba(0,0,0,0.15)',
                      }}
                    >
                      <span className="block truncate font-bold">
                        {b.rule.name || b.rule.channel.name}
                      </span>
                      {b.end - b.start >= 60 && (
                        <span className="block truncate opacity-85">
                          {minutesLabel(b.start)}–{minutesLabel(b.end)}
                        </span>
                      )}
                    </button>
                  );
                })}
                {/* Band of what actually goes on air */}
                {effective.map((s, i) => (
                  <div
                    key={i}
                    title={t('schedules.onAirTitle', {
                      channel: s.channelId
                        ? (channelNames.get(s.channelId) ?? '')
                        : t('schedules.noChannelLower'),
                      from: minutesLabel(s.start),
                      to: minutesLabel(s.end),
                    })}
                    className="absolute right-0 w-1.5"
                    style={{
                      top: (s.start / 60) * HOUR_PX,
                      height: ((s.end - s.start) / 60) * HOUR_PX,
                      background:
                        s.channelId === null
                          ? 'repeating-linear-gradient(45deg,#d1d3e2,#d1d3e2 3px,#fff 3px,#fff 6px)'
                          : channelColor(s.channelId),
                      opacity: s.scheduleId === null ? 0.45 : 1,
                    }}
                  />
                ))}
                {date === now.date && (
                  <div
                    className="pointer-events-none absolute right-0 left-0 z-20 border-t-2 border-danger"
                    style={{ top: (now.minutes / 60) * HOUR_PX }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
