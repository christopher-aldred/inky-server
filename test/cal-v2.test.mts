import assert from "node:assert/strict";
import { test } from "node:test";
import { wrapTitle } from "../utils/cal-v2/render.ts";

// Every character 10 wide
const measure = (s: string) => s.length * 10;

test("wrapTitle keeps a short title on one line", () => {
	assert.deepEqual(wrapTitle(measure, "BSL class", 100, 2), ["BSL class"]);
});

test("wrapTitle wraps onto a second line at a space", () => {
	assert.deepEqual(wrapTitle(measure, "Secret Santa party", 120, 2), [
		"Secret Santa",
		"party",
	]);
});

test("wrapTitle cuts the last line with ... when out of lines", () => {
	assert.deepEqual(
		wrapTitle(measure, "Very long meeting title that wraps", 120, 2),
		["Very long", "meeting..."],
	);
	assert.deepEqual(wrapTitle(measure, "Grace Mike call", 120, 1), [
		"Grace Mik...",
	]);
});

test("wrapTitle breaks a word wider than the line", () => {
	assert.deepEqual(wrapTitle(measure, "abcdefghijklmno", 100, 2), [
		"abcdefghij",
		"klmno",
	]);
});
