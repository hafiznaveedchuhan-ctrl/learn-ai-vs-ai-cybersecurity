// Vite imports a file as a string with "?raw" (used by the tests to read samples).
declare module "*?raw" {
	const text: string;
	export default text;
}
