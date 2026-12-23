import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Field,
  Input,
  Note,
  ProgressLine,
  Status,
  Steps,
  Tag,
  Textarea,
  TextLink,
} from "@whimview/ui";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { BusyButton, ChipDemo, IconDemo, PickerDemo, SheetDemo, SwitchDemo } from "./demos.tsx";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("gallery");
  return { title: t("title"), robots: { index: false } };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg leading-heading">{title}</h2>
      {children}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

export default async function GalleryPage() {
  const t = await getTranslations("gallery");
  return (
    <div className="flex flex-col gap-12 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-xl leading-heading">{t("title")}</h1>
        <p className="max-w-read text-text-2">{t("intro")}</p>
      </header>

      <Section title={t("buttons.title")}>
        <Row>
          <Button>{t("buttons.primary")}</Button>
          <Button variant="secondary">{t("buttons.secondary")}</Button>
          <Button variant="ghost">{t("buttons.ghost")}</Button>
          <BusyButton />
          <IconDemo />
        </Row>
        <Row>
          <Button size="sm">{t("buttons.small")}</Button>
          <Button disabled>{t("buttons.disabled")}</Button>
          <Button variant="secondary" disabled>
            {t("buttons.disabled")}
          </Button>
          <Button variant="ghost" disabled>
            {t("buttons.disabled")}
          </Button>
        </Row>
        <Row>
          <ButtonLink href="#forms" variant="ghost" size="sm">
            {t("buttons.link")}
          </ButtonLink>
          <TextLink href="#forms">{t("buttons.textLink")}</TextLink>
          <TextLink href="#forms" tone="accent">
            {t("buttons.accentLink")}
          </TextLink>
        </Row>
      </Section>

      <Section title={t("forms.title")}>
        <div id="forms" className="flex max-w-read flex-col gap-4">
          <Field label={t("forms.name")} hint={t("forms.nameHint")}>
            {(control) => <Input {...control} placeholder={t("forms.namePlaceholder")} />}
          </Field>
          <Field label={t("forms.email")} error={t("forms.emailError")}>
            {(control) => <Input {...control} type="email" defaultValue="name@" />}
          </Field>
          <Field label={t("forms.brief")}>{(control) => <Textarea {...control} />}</Field>
          <Field label={t("forms.locked")}>
            {(control) => <Input {...control} disabled defaultValue="whimview" />}
          </Field>
        </div>
      </Section>

      <Section title={t("choices.title")}>
        <Row>
          <PickerDemo />
          <ChipDemo />
        </Row>
        <SwitchDemo />
      </Section>

      <Section title={t("states.title")}>
        <Row>
          <Status>{t("states.neutral")}</Status>
          <Status tone="succ">{t("states.succ")}</Status>
          <Status tone="warn">{t("states.warn")}</Status>
          <Status tone="err">{t("states.err")}</Status>
          <Status tone="attention">{t("states.attention")}</Status>
        </Row>
        <Row>
          <Tag>{t("states.tag")}</Tag>
          <Tag variant="fill">{t("states.tagFill")}</Tag>
          <Tag variant="info">{t("states.tagInfo")}</Tag>
        </Row>
        <div className="flex max-w-read flex-col gap-3">
          <Note>{t("states.note")}</Note>
          <Note tone="succ">{t("states.noteSucc")}</Note>
          <Note tone="warn">{t("states.noteWarn")}</Note>
          <Note tone="err" title={t("states.noteErrTitle")}>
            {t("states.noteErr")}
          </Note>
        </div>
      </Section>

      <Section title={t("progress.title")}>
        <Card className="flex max-w-read flex-col gap-4">
          <ProgressLine value={0.5} label={t("progress.line")} />
          <Steps
            label={t("progress.steps")}
            steps={[
              { id: "brief", title: t("progress.brief"), state: "done" },
              {
                id: "directions",
                title: t("progress.directions"),
                description: t("progress.directionsNote"),
                state: "current",
              },
              { id: "review", title: t("progress.review"), state: "pending" },
              { id: "code", title: t("progress.code"), state: "pending" },
            ]}
          />
        </Card>
      </Section>

      <Section title={t("overlays.title")}>
        <Row>
          <SheetDemo />
        </Row>
        <EmptyState
          title={t("overlays.emptyTitle")}
          description={t("overlays.emptyDescription")}
          action={<Button variant="secondary">{t("overlays.emptyAction")}</Button>}
        />
      </Section>
    </div>
  );
}
