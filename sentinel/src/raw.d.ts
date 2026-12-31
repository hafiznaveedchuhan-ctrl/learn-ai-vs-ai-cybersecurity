// Vite imports a file as a string with "?raw" (used to read the samples).
declare module "*?raw" {
	const text: string;
	export default text;
}
