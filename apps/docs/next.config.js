import createMDX from "@next/mdx";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Páginas da documentação são escritas em MDX (app/**/page.mdx).
  pageExtensions: ["js", "jsx", "md", "mdx", "ts", "tsx"],
};

const withMDX = createMDX({
  options: {
    // Com Turbopack os plugins precisam ser informados pelo nome (string).
    // remark-gfm habilita tabelas, listas de tarefas e links automáticos.
    remarkPlugins: ["remark-gfm"],
  },
});

export default withMDX(nextConfig);
