/**
 * Calendar v2: portrait 1200×1600 (rotated to 1600×1200 for the panel).
 * Top to bottom: photo, four days of calendar events with the daily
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
	photoHeight: 630,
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
/** Even white gap (px) above and below the daily strip's ink and under the
 * graph's rain % row, per Chris. */
const EDGE_PAD = 24;
/** The weather screen leaves 11px under its rain % row (×1.5 when scaled,
 * 16px of clear rows as drawn); the rest of EDGE_PAD is blank space below the graph. */
const graphBottomGap = 16;
const graphTop =
	CAL_V2.height - graphHeight - Math.max(0, EDGE_PAD - graphBottomGap);
/** Daily strip ink (icons and labels) is 62px tall and starts 6.5px above
 * the strip's text origin. */
const STRIP_INK = { height: 62, above: 6.5 } as const;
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
		ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
		ctx.restore();
	} catch (e) {
		console.warn("photo background not found or failed to load", e);
	}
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

/** Four day columns plus the daily forecast strip, in 800-wide units. */
function drawCalendar(
	ctx: SKRSContext2D,
	input: CalV2Input,
	height: number,
) {
	const width = 800;
	const { groupedEvents, dailyForecast, now } = input;

	ctx.fillStyle = "#FF0000";
	ctx.font = "42px Mania";
	ctx.fillText("Calendar events", 20, 50);

	const dateStr = now.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: CALENDAR_TIMEZONE,
	});
	ctx.font = "32px Mania";
	ctx.fillStyle = "#666";
	ctx.fillText(dateStr, width - ctx.measureText(dateStr).width - 20, 50);

	const totalColumns = 4;
	const horizontalPadding = 20;
	const columnGutter = 10;
	const columnWidth =
		(width - horizontalPadding * 2 - columnGutter * (totalColumns - 1)) /
		totalColumns;
	const toBase = (px: number) => (px - calendarTop) / CAL_V2.scale;
	const stripRuleY = toBase(stripRulePx);
	const weatherStripY = toBase(
		stripRulePx + CAL_V2.rule / 2 + EDGE_PAD + STRIP_INK.above,
	);
	const lineHeight = 25;
	const maxContentY = weatherStripY - lineHeight;

	let dayIndex = 0;
	for (const [date, events] of groupedEvents) {
		if (dayIndex >= totalColumns) break;
		const x = horizontalPadding + dayIndex * (columnWidth + columnGutter);
		let y = 90;

		ctx.fillStyle = "#000";
		ctx.font = "26px Mania";
		ctx.fillText(date, x, y);
		ctx.strokeStyle = "#000";
		ctx.beginPath();
		ctx.moveTo(x, y + 10);
		ctx.lineTo(x + columnWidth - 14, y + 10);
		ctx.stroke();
		y += 40;

		for (const event of events) {
			if (y + lineHeight > maxContentY) break;
			ctx.font = "18px Mania";
			if (!event.isAllDay) {
				ctx.fillStyle = "#666";
				ctx.fillText(event.time, x, y);
			}
			ctx.fillStyle = "#000";
			let title = event.title;
			const maxWidth = event.isAllDay ? columnWidth - 10 : columnWidth - 55;
			while (title.length > 0 && ctx.measureText(`${title}...`).width > maxWidth) {
				title = title.slice(0, -1);
			}
			if (title !== event.title) title += "...";
			ctx.fillText(title, event.isAllDay ? x : x + 50, y);
			y += lineHeight;
		}
		dayIndex++;
	}

	if (groupedEvents.size === 0) {
		ctx.font = "26px Mania";
		ctx.fillStyle = "#666";
		ctx.fillText("No upcoming events", 20, 130);
	}

	ctx.strokeStyle = "#000";
	for (let i = 1; i < totalColumns; i++) {
		const dx = horizontalPadding + i * (columnWidth + columnGutter) - 12;
		ctx.beginPath();
		ctx.moveTo(dx, 70);
		ctx.lineTo(dx, maxContentY + 10);
		ctx.stroke();
	}

	ctx.fillStyle = "#000";
	ctx.fillRect(0, stripRuleY - CAL_V2.rule / CAL_V2.scale / 2, width, CAL_V2.rule / CAL_V2.scale);

	dailyForecast.forEach((forecast, index) => {
		const x = index * 160;
		ctx.font = "24px Mania";
		ctx.fillStyle = "#666666";
		// forecast.date is shifted so its UTC date is the local date
		const day = forecast.date.toLocaleDateString("en-GB", {
			weekday: "short",
			timeZone: "UTC",
		});
		ctx.fillText(day, x + 30, weatherStripY + 25);
		const icon = weatherIcons[getWeatherIcon(forecast.weather)];
		if (icon) ctx.drawImage(icon, x + 75, weatherStripY - 3, 40, 40);
		ctx.fillStyle = "#000000";
		ctx.fillText(`${forecast.temp}°`, x + 120, weatherStripY + 15);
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
