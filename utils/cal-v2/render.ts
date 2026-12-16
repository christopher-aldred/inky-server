/**
 * Calendar v2: portrait 1200×1600 (rotated to 1600×1200 for the panel).
 * Top to bottom: photo, three days of calendar events with the daily
 * forecast strip, then the weather screen's temperature graph (day/night
 * shading with the high and low).
 */
import {
	createCanvas,
	loadImage,
	type SKRSContext2D,
} from "@napi-rs/canvas";
import { readdirSync } from "node:fs";
import path from "node:path";
import type { ProcessedEvent } from "../calendar-processing.types";
import { CALENDAR_TIMEZONE } from "../calendar-events";
import { registerManiaFont } from "../canvas";
import {
	getWeatherIcon,
	loadWeatherIcons,
	NIGHT_ICON_TYPES,
	weatherIcons,
} from "../weather";
import type { WeatherForecast } from "../weather.types";
import { drawGraph } from "../weather-screen/graph";
import { GRAPH, SCREEN } from "../weather-screen/layout";
import type { ScreenModel } from "../weather-screen/model";

export const CAL_V2 = {
	width: 1200,
	height: 1600,
	/** Everything below the photo is drawn at 800px wide and scaled up. */
	scale: 1200 / 800,
	photoHeight: 655,
	/** The weather graph's slice of the 800×480 weather screen. */
	graphFrom: GRAPH.topRuleY,
	graphTo: SCREEN.height,
	/** Thickness of the black rules between photo, graph, calendar and
	 * forecast strip, in px. */
	rule: 3,
} as const;

const graphHeight = (CAL_V2.graphTo - CAL_V2.graphFrom) * CAL_V2.scale;
/** Calendar sits under the photo, the weather graph at the bottom. */
const calendarTop = CAL_V2.photoHeight;
/** One gap (px) used between sections: under the photo rule, round the daily strip, and matching the graph's own 16px row gaps. */
const EDGE_PAD = 16;
/** The picture frame hides about the bottom 80px of the panel, so the
 * graph's rain % row ends this far above the bottom edge (per Chris's photo
 * of the frame, which cut off the hours and percentages). */
const FRAME_SAFE_BOTTOM = 88;
/** The weather screen leaves 11px under its rain % row (×1.5 when scaled,
 * 16px of clear rows as drawn); the rest of FRAME_SAFE_BOTTOM is blank. */
const graphBottomGap = 16;
const graphTop =
	CAL_V2.height - graphHeight - Math.max(0, FRAME_SAFE_BOTTOM - graphBottomGap);
/** Daily strip ink: the 40px icons (60px on the panel) set its height. */
const STRIP_INK = { height: 60 } as const;
/** Centre of the rule above the daily strip, in px. */
const stripRulePx = graphTop - 2 * EDGE_PAD - STRIP_INK.height - CAL_V2.rule / 2;
/** Calendar section height in 800-wide units. */
const calendarBaseHeight = (graphTop - calendarTop) / CAL_V2.scale;

export interface CalV2Input {
	now: Date;
	groupedEvents: Map<string, ProcessedEvent[]>;
	dailyForecast: WeatherForecast[];
	/** Weather screen graph; null leaves the space blank. */
	graph: ScreenModel["graph"] | null;
	/** File name in public/photos; a random one when left out. */
	photo?: string;
}

const PHOTO_DIR = path.join(process.cwd(), "public", "photos");

/** Every photo in public/photos, so adding one needs no code change. */
function photoFiles(): string[] {
	try {
		return readdirSync(PHOTO_DIR).filter((f) => /\.jpe?g$/i.test(f));
	} catch {
		return [];
	}
}

/**
 * Where each photo sits in its crop, top to bottom: 0 keeps the top edge, 1
 * keeps the bottom, 0.5 (any photo not listed) keeps the middle. Chosen by eye
 * so faces clear the frame's top lip and the day/time corner, and nobody's head
 * or chin is cut off. Only the 4:3 and square photos have height to spare; the
 * ~1200x630 ones were cropped by hand already.
 */
export const PHOTO_FOCUS_Y: Record<string, number> = {
	"1.jpeg": 0.25,
	"2.jpeg": 0.75,
	"3.jpeg": 0.35,
	"4.jpeg": 0.1,
	"5.jpeg": 0.3,
	"6.jpeg": 0,
	"7.jpeg": 0.3,
	"8.jpeg": 0.15,
	"9.jpeg": 0.35,
	"10.jpeg": 0.35,
	"11.jpeg": 0.4,
	"12.jpeg": 0.1,
	"13.jpeg": 0.3,
	"15.jpeg": 0.35,
	"16.jpeg": 0.45,
};

async function drawPhoto(ctx: SKRSContext2D, photo: string | undefined) {
	if (!photo) return;
	try {
		const img = await loadImage(path.join(PHOTO_DIR, photo));
		const w = CAL_V2.width;
		const h = CAL_V2.photoHeight;
		// object-fit: cover
		const s = Math.max(w / img.width, h / img.height);
		const dw = img.width * s;
		const dh = img.height * s;
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, w, h);
		ctx.clip();
		const fy = PHOTO_FOCUS_Y[photo] ?? 0.5;
		ctx.drawImage(img, (w - dw) / 2, (h - dh) * fy, dw, dh);
		ctx.restore();
	} catch (e) {
		console.warn("photo background not found or failed to load", e);
	}
}

/** Day and time in the photo's top-left corner, in white on a soft black fade so it
 * reads over any picture. Times are London's, not the server's. */
function drawDayTime(ctx: SKRSContext2D, now: Date) {
	const text = new Intl.DateTimeFormat("en-GB", {
		timeZone: CALENDAR_TIMEZONE,
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	})
		.format(now)
		.replace(",", "");
	ctx.save();
	ctx.font = "48px Mania";
	ctx.textBaseline = "alphabetic";
	const m = ctx.measureText(text);
	// Same 30px left margin as the calendar; extra at the top as the frame overlaps it
	const pad = 30;
	const top = 44;
	const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
	const w = (m.width + pad) * 1.6;
	const h = (inkH + top) * 2.4;
	// Soft oval of black from the corner, so there's no hard edge
	ctx.save();
	ctx.scale(1, h / w);
	const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
	fade.addColorStop(0, "rgba(0,0,0,0.9)");
	fade.addColorStop(0.6, "rgba(0,0,0,0.75)");
	fade.addColorStop(1, "rgba(0,0,0,0)");
	ctx.fillStyle = fade;
	ctx.fillRect(0, 0, w, w);
	ctx.restore();
	ctx.fillStyle = "#FFF";
	ctx.fillText(text, pad, top + m.actualBoundingBoxAscent);
	ctx.restore();
}

/** The weather screen's graph, rendered at its own size and scaled up with
 * hard pixel edges so the 1px night dither stays crisp. */
function drawWeatherGraph(
	ctx: SKRSContext2D,
	graph: ScreenModel["graph"],
	top: number,
) {
	const g = createCanvas(SCREEN.width, SCREEN.height);
	const gctx = g.getContext("2d");
	gctx.fillStyle = "#FFFFFF";
	gctx.fillRect(0, 0, SCREEN.width, SCREEN.height);
	drawGraph(gctx, graph);

	ctx.save();
	ctx.imageSmoothingEnabled = false;
	const sliceH = CAL_V2.graphTo - CAL_V2.graphFrom;
	ctx.drawImage(
		g,
		0,
		CAL_V2.graphFrom,
		SCREEN.width,
		sliceH,
		0,
		top,
		CAL_V2.width,
		sliceH * CAL_V2.scale,
	);
	ctx.restore();
}

/** Type and spacing for the calendar, in 800-wide units (×1.5 on the
 * panel). Sizes step down evenly and match the weather graph: day headers
 * share the graph's high/low size (28), the strip shares its labels (24). */
const CAL = {
	headerFont: "28px Mania",
	eventFont: "20px Mania",
	stripFont: "24px Mania",
	/** Same margin on both sides, so columns and strip sit centred. */
	margin: 24,
	/** Space between columns; the divider sits in the middle of it. */
	gutter: 24,
	/** One event per line; titles too long for the column end in "...". */
	lineHeight: 24,
	/** Extra space between one event and the next. */
	eventGap: 6,
	/** Titles stay on one line (Chris disliked wrapping). */
	maxTitleLines: 1,
	/** Gap between an event's time and its title. */
	timeGap: 8,
	/** Strip: icon size and the gaps either side of it. */
	stripIcon: 40,
	stripGap: 6,
} as const;

/** Split a title into lines that fit maxWidth, ending the last with "..."
 * when the title doesn't all fit. */
export function wrapTitle(
	measure: (s: string) => number,
	title: string,
	maxWidth: number,
	maxLines: number,
): string[] {
	const words = title.trim().split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let line = "";
	while (words.length > 0) {
		const next = line ? `${line} ${words[0]}` : words[0];
		if (measure(next) <= maxWidth) {
			line = next;
			words.shift();
			continue;
		}
		if (!line) {
			// One word wider than the line: break it by characters
			let cut = words[0].length;
			while (cut > 1 && measure(words[0].slice(0, cut)) > maxWidth) cut--;
			line = words[0].slice(0, cut);
			if (cut === words[0].length) words.shift();
			else words[0] = words[0].slice(cut);
		}
		if (lines.length + 1 >= maxLines) break;
		lines.push(line);
		line = "";
	}
	if (words.length === 0) {
		if (line) lines.push(line);
		return lines;
	}
	// Out of lines: cut the last one and mark it
	let last = line;
	while (last.length > 0 && measure(`${last}...`) > maxWidth) {
		last = last.slice(0, -1).trimEnd();
	}
	lines.push(`${last}...`);
	return lines;
}

/** Three day columns plus the daily forecast strip, in 800-wide units. */
function drawCalendar(
	ctx: SKRSContext2D,
	input: CalV2Input,
	height: number,
) {
	const width = 800;
	const { groupedEvents, dailyForecast } = input;

	const totalColumns = 3;
	const columnWidth =
		(width - CAL.margin * 2 - CAL.gutter * (totalColumns - 1)) / totalColumns;
	const toBase = (px: number) => (px - calendarTop) / CAL_V2.scale;
	const stripRuleY = toBase(stripRulePx);
	const stripTop = toBase(stripRulePx + CAL_V2.rule / 2 + EDGE_PAD);
	/** Headers start the same gap below the photo's rule as the strip sits
	 * below its own. */
	const contentTop = EDGE_PAD / CAL_V2.scale;
	const contentBottom = stripRuleY - CAL_V2.rule / CAL_V2.scale / 2 - contentTop;

	ctx.textBaseline = "alphabetic";
	ctx.font = CAL.headerFont;
	const headerAscent = ctx.measureText("H").actualBoundingBoxAscent;
	ctx.font = CAL.eventFont;
	const eventAscent = ctx.measureText("H").actualBoundingBoxAscent;
	const timeWidth = ctx.measureText("00:00").width;

	let dayIndex = 0;
	for (const [date, events] of groupedEvents) {
		if (dayIndex >= totalColumns) break;
		const x = CAL.margin + dayIndex * (columnWidth + CAL.gutter);
		const headerBase = contentTop + headerAscent;

		ctx.fillStyle = "#000";
		ctx.font = CAL.headerFont;
		ctx.fillText(date, x, headerBase);
		const ruleY = headerBase + 10;
		ctx.fillRect(x, ruleY, columnWidth, 1);

		// First event's ink starts the same gap under the header rule
		let y = ruleY + 12 + eventAscent;
		ctx.font = CAL.eventFont;
		for (const [n, event] of events.entries()) {
			const hidden = events.length - n;
			// Keep the last row for "+N more" when the rest won't fit
			const lastRow = y + CAL.lineHeight + CAL.eventGap > contentBottom;
			if (y > contentBottom || (lastRow && hidden > 1)) {
				if (y <= contentBottom) {
					ctx.fillStyle = "#666";
					ctx.fillText(`+${hidden} more`, x, y);
				}
				break;
			}
			const titleX = event.isAllDay ? x : x + timeWidth + CAL.timeGap;
			const maxWidth = x + columnWidth - titleX;
			const linesLeft = Math.floor((contentBottom - y) / CAL.lineHeight) + 1;
			const lines = wrapTitle(
				(s) => ctx.measureText(s).width,
				event.title,
				maxWidth,
				Math.min(CAL.maxTitleLines, linesLeft),
			);
			if (!event.isAllDay) {
				ctx.fillStyle = "#666";
				ctx.fillText(event.time, x, y);
			}
			ctx.fillStyle = "#000";
			for (const line of lines) {
				ctx.fillText(line, titleX, y);
				y += CAL.lineHeight;
			}
			y += CAL.eventGap;
		}
		dayIndex++;
	}

	if (groupedEvents.size === 0) {
		ctx.font = CAL.headerFont;
		ctx.fillStyle = "#666";
		ctx.fillText("No upcoming events", CAL.margin, contentTop + headerAscent);
	}

	ctx.fillStyle = "#000";
	for (let i = 1; i < totalColumns; i++) {
		const dx = Math.round(
			CAL.margin + i * (columnWidth + CAL.gutter) - CAL.gutter / 2,
		);
		// From the header's top to the strip's rule, not past it
		ctx.fillRect(dx, contentTop, 1, stripRuleY - contentTop);
	}

	ctx.fillRect(0, stripRuleY - CAL_V2.rule / CAL_V2.scale / 2, width, CAL_V2.rule / CAL_V2.scale);

	// Daily strip: each day's name, icon and temperature centred in its
	// fifth of the width, icon top on the strip's padding line.
	ctx.font = CAL.stripFont;
	const stripAscent = ctx.measureText("H").actualBoundingBoxAscent;
	const cell = width / Math.max(1, dailyForecast.length);
	dailyForecast.forEach((forecast, index) => {
		// forecast.date is shifted so its UTC date is the local date
		const day = forecast.date.toLocaleDateString("en-GB", {
			weekday: "short",
			timeZone: "UTC",
		});
		const temp = `${forecast.temp}°`;
		const dayW = ctx.measureText(day).width;
		const tempW = ctx.measureText(temp).width;
		const groupW = dayW + CAL.stripGap + CAL.stripIcon + CAL.stripGap + tempW;
		const x = index * cell + (cell - groupW) / 2;
		const iconTop = stripTop;
		// Day name centred on the icon; temperature level with the icon's top
		ctx.fillStyle = "#666666";
		ctx.fillText(day, x, iconTop + CAL.stripIcon / 2 + stripAscent / 2 + 4);
		const icon = weatherIcons[getWeatherIcon(forecast.weather)];
		if (icon)
			ctx.drawImage(icon, x + dayW + CAL.stripGap, iconTop, CAL.stripIcon, CAL.stripIcon);
		ctx.fillStyle = "#000000";
		ctx.fillText(
			temp,
			x + dayW + CAL.stripGap * 2 + CAL.stripIcon,
			iconTop + stripAscent + 2,
		);
	});
}

/** Portrait render, before rotating for the panel. */
export async function renderCalV2Portrait(input: CalV2Input) {
	registerManiaFont();
	await loadWeatherIcons(NIGHT_ICON_TYPES);

	const canvas = createCanvas(CAL_V2.width, CAL_V2.height);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, CAL_V2.width, CAL_V2.height);

	const photos = photoFiles();
	await drawPhoto(
		ctx,
		input.photo ?? photos[Math.floor(Math.random() * photos.length)],
	);
	drawDayTime(ctx, input.now);
	if (input.graph && input.graph.points.length > 0) {
		drawWeatherGraph(ctx, input.graph, graphTop);
	}

	ctx.save();
	ctx.translate(0, calendarTop);
	ctx.scale(CAL_V2.scale, CAL_V2.scale);
	drawCalendar(ctx, input, calendarBaseHeight);
	ctx.restore();

	// A rule between each section, the same weight as the strip's
	ctx.fillStyle = "#000";
	ctx.fillRect(0, calendarTop - CAL_V2.rule, CAL_V2.width, CAL_V2.rule);
	ctx.fillRect(0, graphTop, CAL_V2.width, CAL_V2.rule);
	return canvas;
}

/** JPEG for the panel: the portrait layout turned to 1600×1200. */
export async function renderCalV2(input: CalV2Input): Promise<Buffer> {
	const portrait = await renderCalV2Portrait(input);
	const rotated = createCanvas(CAL_V2.height, CAL_V2.width);
	const rctx = rotated.getContext("2d");
	rctx.translate(CAL_V2.height, 0);
	rctx.rotate(Math.PI / 2);
	rctx.drawImage(portrait, 0, 0);
	return rotated.toBuffer("image/jpeg");
}
