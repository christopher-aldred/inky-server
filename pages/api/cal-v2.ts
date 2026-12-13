import type { NextApiRequest, NextApiResponse } from "next";
import { convertCalendarsToJSON } from "../../utils/cal";
import type { CalendarData } from "../../utils/cal.types";
import { renderCalV2 } from "../../utils/cal-v2/render";
import { CALENDAR_TIMEZONE, dateKeyIn } from "../../utils/calendar-events";
import {
	groupEventsByDateFourColumn,
	processCalendarData,
} from "../../utils/calendar-processing";
import { firstQueryValue, queryValues } from "../../utils/query";
import { getWeatherDetails, getWeatherForecast } from "../../utils/weather";
import { buildScreenModel } from "../../utils/weather-screen/model";

export default async function handler(
	req: NextApiRequest,
	res: NextApiResponse,
) {
	try {
		const location = firstQueryValue(req.query.location) || "London,UK";
		const urls = queryValues(req.query.url);

		const [calendarData, dailyForecast, details] = await Promise.all([
			urls.length > 0
				? convertCalendarsToJSON(urls)
				: Promise.resolve({} as CalendarData),
			getWeatherForecast(location),
			// The graph is a bonus: without it the calendar still renders
			getWeatherDetails(location).catch((e) => {
				console.warn("weather graph unavailable", e);
				return null;
			}),
		]);

		const now = new Date();
		const groupedEvents = groupEventsByDateFourColumn(
			processCalendarData(calendarData),
			dateKeyIn(now.getTime(), CALENDAR_TIMEZONE),
		);
		const graph = details
			? buildScreenModel(details, {
					location,
					now: Math.floor(now.getTime() / 1000),
				}).graph
			: null;

		const buffer = await renderCalV2({
			now,
			groupedEvents,
			dailyForecast,
			graph,
		});
		res.setHeader("Content-Type", "image/jpeg");
		res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
		res.setHeader("Pragma", "no-cache");
		res.setHeader("Expires", "0");
		res.send(buffer);
	} catch (error: unknown) {
		console.error("Error:", error);
		res.status(500).json({
			error: "Failed to generate calendar image",
			details: error instanceof Error ? error.message : String(error),
		});
	}
}
