import { defineConfig } from "vite";
export default defineConfig({
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          /use (client|no memo)/.test(warning.message)
        )
          return;
        warn(warning);
      },
      output: {
        codeSplitting: {
          groups: [
            { name: "graph", test: /@xyflow|@dagrejs|d3-/ },
            {
              name: "markdown",
              test: /markdown|micromark|unified|mdast|hast|remark/,
            },
          ],
        },
      },
    },
  },
});
