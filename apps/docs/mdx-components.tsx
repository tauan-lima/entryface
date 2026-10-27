import type { MDXComponents } from "mdx/types";

// Obrigatório para o @next/mdx no App Router. Os estilos vêm de `.prose` (globals.css).
const components: MDXComponents = {};

export function useMDXComponents(): MDXComponents {
  return components;
}
