import { serve } from "@slice/server";

export default serve({
  data: {},
  api: {
    "GET /api/forms": async () => ({ forms: [] }),
  },
});
