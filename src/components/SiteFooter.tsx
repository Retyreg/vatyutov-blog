import { t, type Locale } from "@/lib/i18n";
import { AUTHOR, CALENDLY, SOCIALS } from "@/lib/site";

export function SiteFooter({ locale }: { locale: Locale }) {
  const strings = t(locale);

  return (
    <footer className="mt-24 border-t border-hairline">
      <div className="container-wide flex flex-wrap items-center gap-x-5 gap-y-2 py-8 text-sm">
        <span className="text-muted">
          © {new Date().getUTCFullYear()} {locale === "ru" ? AUTHOR.nameRu : AUTHOR.name}
        </span>

        {SOCIALS.map((social) => (
          <a
            key={social.key}
            href={social.href}
            target="_blank"
            rel="noopener noreferrer"
            className="muted-link"
          >
            {social.label}
          </a>
        ))}

        <a href={CALENDLY} target="_blank" rel="noopener noreferrer" className="muted-link">
          {strings.bookCall}
        </a>
        <a href={`/rss/${locale}.xml`} className="muted-link">
          {strings.rss}
        </a>
      </div>
    </footer>
  );
}
