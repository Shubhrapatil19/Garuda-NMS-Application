import { redirect } from "next/navigation";

export default function DocsPage() {
  redirect("https://garuda-nms.duckdns.org/swagger-ui/index.html#/");
}
