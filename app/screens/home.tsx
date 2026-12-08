import { Page } from "@slice/kit";
import { Questions } from "../open/parts/questions.tsx";

export default function Home() {
  return (
    <Page title="Forms">
      <Questions />
    </Page>
  );
}
