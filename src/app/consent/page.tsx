import { legal } from "../../content/legal";
export default function ConsentPage() {
  return <article className="panel"><h1>{legal.consentTitle}</h1><p>{legal.placeholder}</p></article>;
}
