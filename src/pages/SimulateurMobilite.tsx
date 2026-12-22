import { useMemo, useState } from "react";

type Projet = "emploi" | "reconversion" | "creation" | "interne" | "retraite";
type ResultLine = { label: string; amount: number; explanation: string };

const SMIC = 1897.35;
const PLAFOND_EXONERATION = 48900;
const euro = (value: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(value)) + " €";

const completeMonths = (start: Date, end: Date) => {
  const months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
  return end.getDate() < start.getDate() ? months - 1 : months;
};

const conventionRate = (years: number, senior: boolean) =>
  years < 1
    ? 0
    : Math.min(
        101,
        3 * Math.min(years, 9) +
          4 * Math.max(0, Math.min(years, 25) - 9) +
          (senior ? (years >= 20 ? 10 : years >= 10 ? 5 : 0) : 0),
      );

const legalMonths = (months: number) =>
  months < 8 ? 0 : Math.min(months, 120) / 48 + Math.max(0, months - 120) / 36;

function calculate(input: {
  project: Projet;
  salary: number;
  hireDate: Date;
  leaveDate: Date;
  senior: boolean;
  micro: boolean;
  cdiMonths: number;
}) {
  if (input.project === "interne") {
    return { total: 15000, lines: [{ label: "Prime de mobilité interne", amount: 15000, explanation: "Prime prévue pour un changement de métier qui modifie le contrat de travail." }], notes: ["Prime versée une fois la période probatoire validée."] };
  }

  const months = completeMonths(input.hireDate, input.leaveDate);
  const years = Math.floor(months / 12);
  const monthlySalary = input.salary / 12;

  if (input.project === "retraite") {
    const rate = years >= 30 ? 60 : years >= 20 ? 40 : years >= 10 ? 20 : 0;
    const extraMonths = years >= 15 ? 6 : years >= 10 ? 4 : years >= 5 ? 3 : 0;
    const departure = Math.round(input.salary * rate / 100);
    const supplement = Math.round(monthlySalary * extraMonths);
    return {
      total: departure + supplement,
      lines: [
        { label: "Indemnité de départ", amount: departure, explanation: rate ? rate + " % du salaire annuel selon le barème de la convention collective." : "La convention la prévoit à partir de 10 ans d'ancienneté." },
        { label: "Supplément de l'accord", amount: supplement, explanation: extraMonths ? extraMonths + " mois de salaire." : "À partir de 5 ans d'ancienneté dans le groupe." },
      ],
      notes: ["Estimation pour un départ à la retraite à taux plein."],
    };
  }

  const rate = conventionRate(years, input.senior);
  const convention = input.salary * rate / 100;
  const legal = input.salary / 12 * legalMonths(months);
  const base = Math.round(Math.max(convention, legal));
  const rawAdditional = 2.5 * base;
  const additional = Math.round(Math.min(100000, Math.max(10000, rawAdditional)));
  const duration = input.project === "reconversion" ? 12 : 9;
  const floorApplies = 0.85 * SMIC > 0.75 * monthlySalary;
  const allowance = Math.max(0.75 * monthlySalary, 0.85 * SMIC);
  const paidMonths = input.project === "creation" || !input.cdiMonths ? duration : Math.min(input.cdiMonths, duration);
  const leaveAllowance = Math.round(allowance * paidMonths);
  const hiringBonus = Math.round(0.9 * allowance * (duration - paidMonths));
  const creationAid = input.project === "creation" ? (input.micro ? 10000 : 12000) : 0;
  const indemnities = base + additional;
  const lines: ResultLine[] = [
    { label: "Indemnité de base", amount: base, explanation: convention >= legal ? rate + " % du salaire annuel selon la convention collective. Le minimum légal donnerait " + euro(legal) + "." : "Minimum légal, plus favorable que la convention collective." },
    { label: "Indemnité additionnelle", amount: additional, explanation: rawAdditional < 10000 ? "Minimum garanti par l'accord." : rawAdditional > 100000 ? "Maximum prévu par l'accord." : "2,5 fois l'indemnité de base." },
    { label: "Allocation de congé", amount: leaveAllowance, explanation: paidMonths + " mois à " + euro(allowance) + " (" + (floorApplies ? "plancher de 85 % du SMIC" : "75 % du salaire mensuel") + ")." },
  ];
  if (hiringBonus) lines.push({ label: "Prime d'embauche en CDI", amount: hiringBonus, explanation: "90 % des mois d'allocation restants, selon les conditions de l'accord." });
  if (creationAid) lines.push({ label: "Aide à la création", amount: creationAid, explanation: input.micro ? "Aide prévue pour une micro-entreprise." : "Aide à la création ou reprise d'entreprise." });

  const notes = [
    "Ancienneté retenue : " + years + " an(s) et " + (months % 12) + " mois, arrêtée au début du congé.",
    "L'indemnité additionnelle est comprise entre 10 000 € et 100 000 €.",
  ];
  if (input.project === "emploi") notes.push("Une aide à la formation d'adaptation au nouveau poste peut également être prévue, jusqu'à 4 000 €.");
  if (input.project === "reconversion") notes.push("Une prise en charge de formation peut s'ajouter, sous conditions.");
  if (input.project === "creation") notes.push("Une avance sur une partie de l'indemnité additionnelle peut être possible sur présentation du justificatif prévu par l'accord.");
  if (floorApplies) notes.push("Le plancher de 85 % du SMIC est calculé sur un temps plein : faites vérifier le montant en cas de temps partiel.");
  if (indemnities > PLAFOND_EXONERATION) notes.push("Une partie des indemnités dépasse le plafond d'exonération indicatif de " + euro(PLAFOND_EXONERATION) + " mentionné dans le simulateur source.");

  return { total: indemnities + leaveAllowance + hiringBonus + creationAid, lines, notes };
}

const formatDate = (date: Date) => date.toLocaleDateString("fr-FR");
const formatDateInput = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
const parseDate = (value: string) => value ? new Date(value + "T12:00:00") : null;
const parseSalary = (value: string) => {
  const normalized = value.toLowerCase().replace(/[\\s€]/g, "").replace(",", ".");
  if (!/^[\\d.]+k?$/.test(normalized)) return Number.NaN;
  const amount = Number.parseFloat(normalized);
  return normalized.endsWith("k") ? amount * 1000 : amount;
};

export default function SimulateurMobilite() {
  const today = new Date();
  const defaultLeave = new Date(today.getFullYear(), today.getMonth() + 3, 1);
  const [project, setProject] = useState<Projet>("emploi");
  const [salary, setSalary] = useState("30 000");
  const [hireDate, setHireDate] = useState("2017-06-12");
  const [leaveDate, setLeaveDate] = useState(formatDateInput(defaultLeave));
  const [senior, setSenior] = useState(false);
  const [micro, setMicro] = useState(false);
  const [cdiMonths, setCdiMonths] = useState(0);

  const salaryNumber = Number(salary.replace(/\s/g, "").replace(",", ".").replace(/€/g, ""));
  const hire = parseDate(hireDate);
  const leave = parseDate(leaveDate);
  const isInternal = project === "interne";
  const isLeaving = project !== "interne" && project !== "retraite";
  const duration = project === "reconversion" ? 12 : 9;
  const error = useMemo(() => {
    if (isInternal) return "";
    if (!(salaryNumber > 0)) return "Entrez votre salaire brut annuel en chiffres, par exemple 30 000.";
    if (salaryNumber < 9000) return "Entrez le cumul brut des 12 derniers mois, et non un salaire mensuel.";
    if (!hire) return "Entrez votre date d'embauche.";
    if (!leave) return "Entrez une date de départ.";
    if (hire >= leave) return "La date d'embauche doit être antérieure à la date de départ.";
    if (leave < new Date("2026-12-01T00:00:00")) return "Avant le 1er décembre 2026, l'ancien barème s'applique : ce simulateur ne le calcule pas.";
    if (leave > new Date("2029-04-09T23:59:59")) return "L'accord s'arrête au 9 avril 2029. Choisissez une date antérieure.";
    return "";
  }, [hire, isInternal, leave, salaryNumber]);

  const result = useMemo(() => {
    if (error || !hire || !leave) return null;
    return calculate({ project, salary: salaryNumber, hireDate: hire, leaveDate: leave, senior, micro, cdiMonths });
  }, [cdiMonths, error, hire, leave, micro, project, salaryNumber, senior]);

  const copySummary = async () => {
    if (!result) return;
    const summary = [
      "Simulation GEPP 2027",
      "Projet : " + ({ emploi: "Prendre un emploi ailleurs", reconversion: "Se reconvertir", creation: "Créer ou reprendre une entreprise", interne: "Changer de métier chez Free", retraite: "Partir à la retraite" }[project]),
      ...(!isInternal && hire && leave ? ["Salaire brut annuel : " + euro(salaryNumber), "Embauche : " + formatDate(hire), "Date de départ : " + formatDate(leave)] : []),
      "",
      ...result.lines.map(line => line.label + " : " + euro(line.amount)),
      "Total brut estimé : " + euro(result.total),
      "",
      "Estimation non contractuelle, d'après l'avenant n° 1 du 18 décembre 2026.",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
    } catch {
      window.prompt("Copiez le résumé :", summary);
    }
  };

  const fieldClass = "mt-2 w-full rounded-lg border border-border bg-background px-3 py-3 text-foreground";
  return (
    <main className="mx-auto w-full max-w-6xl min-w-0 px-4 pb-16 pt-32 sm:pt-36" aria-label="Simulateur GEPP 2027">
      <header className="mb-6 rounded-2xl bg-muted/50 p-6 md:p-8">
        <p className="mb-2 text-sm font-semibold uppercase tracking-wide text-primary">FO Com · Accord GEPP 2027</p>
        <h1 className="text-3xl font-bold text-foreground md:text-4xl">Simulateur GEPP 2027</h1>
        <p className="mt-3 max-w-3xl text-muted-foreground">Estimez les montants prévus par l'accord si vous êtes en CDI et si votre emploi est classé « en décroissance ». Le calcul est effectué dans votre navigateur.</p>
      </header>

      <section className="grid gap-6 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.1fr)]">
        <form className="space-y-5 rounded-2xl border border-border bg-card p-5 md:p-6" onSubmit={event => event.preventDefault()}>
          <fieldset>
            <legend className="mb-3 text-lg font-semibold text-foreground">Votre projet</legend>
            <div className="space-y-2">
              {([
                ["emploi", "Prendre un emploi ailleurs", "CDI, ou CDD et intérim d'au moins 6 mois"],
                ["reconversion", "Se reconvertir", "Avec une formation"],
                ["creation", "Créer ou reprendre une entreprise", ""],
                ["interne", "Changer de métier chez Free", ""],
                ["retraite", "Partir à la retraite", "À taux plein"],
              ] as [Projet, string, string][]).map(([value, label, hint]) => (
                <label key={value} className={"flex cursor-pointer items-start gap-3 rounded-xl border p-3 " + (project === value ? "border-primary bg-primary/5" : "border-border")}>
                  <input type="radio" name="projet" value={value} checked={project === value} onChange={() => setProject(value)} className="mt-1 accent-primary" />
                  <span><span className="block font-medium text-foreground">{label}</span>{hint && <span className="block text-sm text-muted-foreground">{hint}</span>}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {!isInternal && <>
            <div>
              <label htmlFor="salary" className="font-semibold text-foreground">Salaire brut des 12 derniers mois</label>
              <p className="text-sm text-muted-foreground">Variable compris, sans prime exceptionnelle. Le cumul brut du bulletin de décembre convient.</p>
              <input id="salary" inputMode="decimal" value={salary} onChange={event => setSalary(event.target.value)} className={fieldClass} />
              <span className="mt-1 block text-xs text-muted-foreground">En euros par an</span>
            </div>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col"><label htmlFor="hire" className="font-semibold leading-6 text-foreground">Date d'embauche</label><p className="min-h-10 text-sm leading-5 text-muted-foreground">Ancienneté reprise comprise.</p><input id="hire" type="date" value={hireDate} onChange={event => setHireDate(event.target.value)} className={fieldClass + " mt-auto min-w-0"} /></div>
              <div className="flex min-w-0 flex-col"><label htmlFor="leave" className="font-semibold leading-6 text-foreground">{isLeaving ? "Début du congé" : "Date de départ"}</label><p className="min-h-10 text-sm leading-5 text-muted-foreground">{isLeaving ? "Comptez environ 3 mois après la candidature." : "Au plus tôt le jour du taux plein."}</p><input id="leave" type="date" value={leaveDate} onChange={event => setLeaveDate(event.target.value)} className={fieldClass + " mt-auto min-w-0"} /></div>
            </div>
          </>}

          {isLeaving && <label className="flex items-center gap-3 text-sm text-foreground"><input type="checkbox" checked={senior} onChange={event => setSenior(event.target.checked)} className="h-5 w-5 accent-primary" />Vous aurez 50 ans ou plus à cette date</label>}
          {isLeaving && project !== "creation" && <div><label htmlFor="cdi" className="font-semibold text-foreground">Embauche en CDI avant la fin du congé</label><select id="cdi" value={cdiMonths} onChange={event => setCdiMonths(Number(event.target.value))} className={fieldClass}><option value={0}>Non, congé complet</option>{Array.from({ length: duration - 1 }, (_, index) => <option key={index + 1} value={index + 1}>Oui, après {index + 1} mois</option>)}</select></div>}
          {project === "creation" && <label className="flex items-center gap-3 text-sm text-foreground"><input type="checkbox" checked={micro} onChange={event => setMicro(event.target.checked)} className="h-5 w-5 accent-primary" />Ce sera une micro-entreprise</label>}
        </form>

        <section className="min-w-0" aria-live="polite">
          <div className="rounded-2xl bg-primary p-6 text-primary-foreground md:p-8">
            <p className="text-sm font-semibold">Total brut estimé</p>
            <p className="mt-2 text-4xl font-bold tracking-tight md:text-5xl">{error ? "—" : result ? euro(result.total) : "—"}</p>
            <p className="mt-2 text-sm opacity-90">{error || (project === "interne" ? "Versés une fois la période probatoire validée." : "Estimation indicative des montants liés à votre projet.")}</p>
          </div>
          {error ? <p role="alert" className="mt-5 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</p> : result && <>
            <div className="mt-5 space-y-3">
              <h2 className="text-xl font-semibold text-foreground">Détail de l'estimation</h2>
              {result.lines.map(line => <div key={line.label} className="rounded-xl border border-border bg-card p-4"><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold text-foreground">{line.label}</h3><strong className="text-lg tabular-nums text-foreground">{euro(line.amount)}</strong></div><p className="mt-1 text-sm text-muted-foreground">{line.explanation}</p></div>)}
            </div>
            <div className="mt-5 rounded-xl border border-border bg-muted/30 p-4"><h2 className="font-semibold text-foreground">À retenir</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{result.notes.map(note => <li key={note}>{note}</li>)}</ul></div>
            <button type="button" onClick={copySummary} className="mt-5 rounded-lg bg-foreground px-5 py-3 font-semibold text-background hover:opacity-90">Copier le résumé</button>
          </>}
        </section>
      </section>

      <section className="mt-10 rounded-2xl bg-muted/40 p-6">
        <h2 className="text-2xl font-bold text-foreground">Avant de vous décider</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <article><h3 className="font-semibold text-foreground">Il faut qu'il reste une place</h3><p className="text-sm text-muted-foreground">Chaque emploi en décroissance a un nombre maximal de départs. Votre manager ou la RH peut vous dire où en est le vôtre.</p></article>
          <article><h3 className="font-semibold text-foreground">Le départ est définitif</h3><p className="text-sm text-muted-foreground">Le contrat est rompu à la fin du congé de mobilité, même si le projet échoue.</p></article>
          <article><h3 className="font-semibold text-foreground">Les délais sont courts</h3><p className="text-sm text-muted-foreground">La RH répond sous 8 semaines. Vous avez ensuite 72 heures pour signer, puis 8 jours calendaires pour vous rétracter.</p></article>
          <article><h3 className="font-semibold text-foreground">Demandez le calcul par écrit</h3><p className="text-sm text-muted-foreground">L'indemnité de base doit être la plus favorable entre celle de la loi et celle de la convention collective (article 26.5).</p></article>
          <article><h3 className="font-semibold text-foreground">Le chômage vient après</h3><p className="text-sm text-muted-foreground">Pas d'inscription à France Travail pendant le congé. Ensuite, le premier versement peut attendre en raison des indemnités reçues.</p></article>
          <article><h3 className="font-semibold text-foreground">Élus et représentants du personnel</h3><p className="text-sm text-muted-foreground">L'inspection du travail doit autoriser la rupture. Vous restez à votre poste en attendant sa réponse.</p></article>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-border p-6">
        <h2 className="text-2xl font-bold text-foreground">Comment c'est calculé</h2>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b border-border text-muted-foreground"><th className="py-3 pr-4">Élément</th><th className="py-3 pr-4">Règle</th><th className="py-3">Source</th></tr></thead><tbody className="divide-y divide-border">
          <tr><th className="py-3 pr-4">Indemnité de base</th><td className="py-3 pr-4">La plus favorable des deux. Convention : 3 % du salaire annuel par année complète jusqu'à 9 ans, 4 % de la 10e à la 25e ; majoration senior de 5 % après 10 ans et 10 % après 20 ans, plafond 101 %. Loi : un quart de mois par année jusqu'à 10 ans, un tiers au-delà.</td><td className="py-3 text-muted-foreground">Avenant, art. 26.5 l ; convention télécoms, art. 4.4.1.2 ; Code du travail, art. R1234-2</td></tr>
          <tr><th className="py-3 pr-4">Indemnité additionnelle</th><td className="py-3 pr-4">2,5 fois la base, entre 10 000 € et 100 000 €.</td><td className="py-3 text-muted-foreground">Avenant, art. 26.5 l</td></tr>
          <tr><th className="py-3 pr-4">Allocation de congé</th><td className="py-3 pr-4">75 % du salaire mensuel, sans descendre sous 85 % du SMIC. Jusqu'à 9 mois, ou 12 en reconversion.</td><td className="py-3 text-muted-foreground">Avenant, art. 26.5 e et f</td></tr>
          <tr><th className="py-3 pr-4">Prime d'embauche en CDI</th><td className="py-3 pr-4">90 % de l'allocation des mois de congé restants.</td><td className="py-3 text-muted-foreground">Avenant, art. 26.5 k</td></tr>
          <tr><th className="py-3 pr-4">Aide à la création</th><td className="py-3 pr-4">12 000 €, ou 10 000 € en micro-entreprise.</td><td className="py-3 text-muted-foreground">Avenant, art. 26.5 n</td></tr>
          <tr><th className="py-3 pr-4">Mobilité interne</th><td className="py-3 pr-4">Prime de 15 000 € pour un changement de métier qui modifie le contrat de travail.</td><td className="py-3 text-muted-foreground">Avenant, art. 23.5 d</td></tr>
          <tr><th className="py-3 pr-4">Retraite</th><td className="py-3 pr-4">Convention : 20 % du salaire annuel après 10 ans, 40 % après 20 ans, 60 % après 30 ans. L'accord ajoute 3, 4 ou 6 mois de salaire dès 5, 10 ou 15 ans.</td><td className="py-3 text-muted-foreground">Avenant, art. 29.1 c ; convention télécoms, art. 4.4.2</td></tr>
        </tbody></table></div>
        <p className="mt-4 text-sm text-muted-foreground">Le calcul part du salaire des 12 derniers mois. Pour l'allocation, l'accord retient la moyenne des 3 derniers mois si elle est plus favorable. L'ancienneté s'arrête au début du congé.</p>
        <p className="mt-3 text-sm text-muted-foreground">Estimation au 22 décembre 2026, d'après l'avenant n° 1 à l'accord GEPP de l'UES iliad signé le 18 décembre 2026. Outil d'information indépendant, non validé par la Direction et sans valeur contractuelle : faites confirmer tout montant par la RH.</p>
      </section>
    </main>
  );
}
