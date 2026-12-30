import { phoneDescription } from './phoneSupport.js'

// Two quick-adds offered on every brand. They have no list price: phone support is worked out from the
// minutes (phoneSupport.js) and a credit is typed in. Kept above SERVICES so check_prices.py ignores them.
export const EXTRA_SERVICES = [
  {
    id: 'phone-support',
    nameFr: "Soutien téléphonique",
    descriptionFr: "",
    name: 'Phone support',
    description: '',
    pick: 'Phone support ($20 first 15 min, then $25 per 15)',
    rate: 0, unit: 'flat', unitLabel: '',
  },
  {
    id: 'credit',
    nameFr: "Crédit",
    descriptionFr: "",
    name: 'Credit',
    description: '',
    pick: 'Credit (takes an amount off)',
    rate: 0, unit: 'flat', unitLabel: '',
  },
]

export const SERVICES = [
  {
    id: 'online-session',
    nameFr: "Séance individuelle en ligne",
    descriptionFr: "Formation personnalisée en IA et en technologie par appel vidéo",
    name: 'One-on-One Online Session',
    description: 'Personalized AI & technology training via video call',
    rate: 60.00,
    unit: 'hour',
    unitLabel: '/hr',
  },
  {
    id: 'inhome-session',
    nameFr: "Séance individuelle à domicile",
    descriptionFr: "Formation personnalisée en IA et en technologie chez vous, dans le secteur de Côte Saint-Luc",
    name: 'One-on-One In-Home Session',
    description: 'Personalized AI & technology training at your home in Côte Saint-Luc area',
    rate: 65.00,
    unit: 'hour',
    unitLabel: '/hr',
  },
  {
    id: 'starter-package',
    nameFr: "Forfait départ (5 heures)",
    descriptionFr: "5 heures de formation personnalisée en IA et en technologie, économie de 25 $",
    name: 'Starter Package (5 Hours)',
    description: '5 hours of personalized AI & technology training — save $25',
    rate: 275.00,
    unit: 'flat',
    unitLabel: 'flat',
  },
  {
    id: 'complete-package',
    nameFr: "Forfait complet (10 heures)",
    descriptionFr: "10 heures de formation approfondie en IA et en technologie, économie de 100 $",
    name: 'Complete Package (10 Hours)',
    description: '10 hours of comprehensive AI & technology training — save $100',
    rate: 500.00,
    unit: 'flat',
    unitLabel: 'flat',
  },
  {
    id: 'group-workshop',
    nameFr: "Atelier de groupe (90 min)",
    descriptionFr: "Atelier d'IA et de technologie en petit groupe, pour 2 à 6 aînés",
    name: 'Group Workshop (90 min)',
    description: 'Small group AI & technology workshop for 2–6 seniors',
    rate: 35.00,
    unit: 'person',
    unitLabel: '/person',
  },
  {
    id: 'discovery-call',
    nameFr: "Appel découverte gratuit (30 min)",
    descriptionFr: "Appel d'introduction sans frais pour discuter de vos objectifs et des options",
    name: 'Free Discovery Call (30 min)',
    description: 'Complimentary introductory call to discuss goals and options',
    rate: 0.00,
    unit: 'flat',
    unitLabel: 'free',
  },
  {
    id: 'custom',
    nameFr: "Service personnalisé",
    descriptionFr: "",
    name: 'Custom Service',
    description: '',
    rate: 0.00,
    unit: 'flat',
    unitLabel: '',
  },
]

// Business quick-add catalog. Mirrors the Pricing section on biz.aiwithrobert.com
// (and FX_PRICE in the toolkit repo): keep the three equal. Prices are CAD before
// GST/QST. Rate x Quantity is the line total, so per-person and per-hour items use
// Quantity. Each line stays editable (name, description, quantity, rate) after
// picking, and "Custom" is still available for anything not listed.
export const BUSINESS_SERVICES = [
  {
    id: 'biz-assessment-small',
    nameFr: "Évaluation des possibilités de l'IA (jusqu'à 5 personnes)",
    descriptionFr: "Vos besoins comparés à votre abonnement IA, évaluation écrite, liste courte de flux de travail et proposition",
    name: 'AI Opportunity Assessment (up to 5 people)',
    description: 'Your needs checked against your AI plan, written assessment, workflow shortlist and proposal',
    rate: 900.00, unit: 'flat', unitLabel: '',
  },
  {
    id: 'biz-assessment-large',
    nameFr: "Évaluation des possibilités de l'IA (6 à 20 personnes)",
    descriptionFr: "Vos besoins comparés à votre abonnement IA, évaluation écrite, liste courte de flux de travail et proposition",
    name: 'AI Opportunity Assessment (6 to 20 people)',
    description: 'Your needs checked against your AI plan, written assessment, workflow shortlist and proposal',
    rate: 1800.00, unit: 'flat', unitLabel: '',
  },
  {
    id: 'biz-workflow',
    nameFr: "Mise en place d'un flux de travail IA (par flux)",
    descriptionFr: "Document du flux de travail, instructions enregistrées dans votre compte IA, essai sur un exemple réel, transfert",
    name: 'AI Workflow Setup (per workflow)',
    description: 'Workflow document, saved instructions set up in your AI account, tested on a real example, handover',
    rate: 2000.00, unit: 'flat', unitLabel: '/workflow',
  },
  {
    id: 'biz-condition',
    nameFr: "Condition de flux de travail (configuration supplémentaire selon votre forfait)",
    descriptionFr: "Configuration additionnelle pour un besoin que votre forfait ne couvre qu'en partie, précisée dans la proposition",
    name: 'Workflow condition (extra setup on your plan)',
    description: 'Additional setup for a need your plan supports only partly, quoted in the proposal',
    rate: 500.00, unit: 'flat', unitLabel: '/condition',
  },
  {
    id: 'biz-training',
    nameFr: "Séance de formation d'équipe (jusqu'à 10 personnes, 3 heures)",
    descriptionFr: "Séance pratique en direct, cahier et diapositives, aide-mémoire à conserver et sondage de rétroaction",
    name: 'Team Training Session (up to 10 people, 3 hours)',
    description: 'Live hands-on session, workbook and slides, take-home handout and feedback survey',
    rate: 1500.00, unit: 'flat', unitLabel: '',
  },
  {
    id: 'biz-training-extra',
    nameFr: "Formation d'équipe : personne supplémentaire",
    descriptionFr: "Chaque personne au-delà des 10 premières d'une séance (la quantité correspond au nombre de personnes en plus)",
    name: 'Team Training: additional person',
    description: 'Each person beyond the first 10 in a training session (set Quantity to the number of extra people)',
    rate: 100.00, unit: 'person', unitLabel: '/person',
  },
  {
    id: 'biz-bundle',
    nameFr: "Forfait de démarrage",
    descriptionFr: "Évaluation (jusqu'à 5 personnes), un flux de travail mis en place et testé, une séance de formation (jusqu'à 10 personnes)",
    name: 'Starter Bundle',
    description: 'Assessment (up to 5 people), one workflow set up and tested, one training session (up to 10 people)',
    rate: 3950.00, unit: 'flat', unitLabel: '',
  },
  {
    id: 'biz-consult-hourly',
    nameFr: "Consultation individuelle en IA (à l'heure)",
    descriptionFr: "Séance de travail individuelle pour un travailleur autonome ou le propriétaire unique d'une entreprise, qui veut une aide ciblée plutôt qu'un forfait complet",
    name: 'One-on-One AI Consult (hourly)',
    description: 'Individual working session for a sole proprietor or the single owner of a business who wants targeted help instead of a full package',
    rate: 175.00, unit: 'hour', unitLabel: '/hr',
  },
  {
    id: 'biz-talk',
    nameFr: "Conférence pour un groupe d'affaires",
    descriptionFr: "Présentation pour votre groupe ou votre événement (prix de départ, confirmé dans la proposition)",
    name: 'Talk for a business group',
    description: 'Presentation for your group or event (price is a starting price, confirmed in the proposal)',
    rate: 500.00, unit: 'flat', unitLabel: '',
  },
  {
    id: 'biz-support',
    nameFr: "Soutien mensuel (environ 2 heures)",
    descriptionFr: "Aide continue pour vos flux de travail IA",
    name: 'Monthly support (about 2 hours)',
    description: 'Ongoing help with your AI workflows',
    rate: 300.00, unit: 'month', unitLabel: '/month',
  },
  {
    id: 'biz-hourly',
    nameFr: "Aide de suivi (à l'heure)",
    descriptionFr: "Aide de suivi pour les clients qui ont déjà un forfait",
    name: 'Follow-up help (hourly)',
    description: 'Follow-up help for clients who already have a package',
    rate: 150.00, unit: 'hour', unitLabel: '/hr',
  },
]

export function getServices(brand) {
  if (brand === 'business') return BUSINESS_SERVICES
  if (brand === 'hub') return [...SERVICES.filter(x => x.id !== 'custom'), ...BUSINESS_SERVICES, SERVICES.find(x => x.id === 'custom')]
  return SERVICES
}

// The catalog wording for a new line in the invoice's language.
export const catalogText = (svc, lang) => lang === 'fr'
  ? { service_name: svc.nameFr || svc.name, description: svc.descriptionFr || svc.description }
  : { service_name: svc.name, description: svc.description }

// Switch lines to the other language, but only text that is still exactly the catalog default.
// Anything typed or edited by hand stays as it is; name and description are judged separately.
export function localizeLines(lines, lang) {
  return lines.map(line => {
    const svc = line.service_id && line.service_id !== 'custom'
      ? [...SERVICES, ...BUSINESS_SERVICES, ...EXTRA_SERVICES].find(x => x.id === line.service_id) : null
    if (!svc) return line
    const want = catalogText(svc, lang)
    const out = { ...line }
    if ([svc.name, svc.nameFr].includes(line.service_name)) out.service_name = want.service_name
    // A logged call keeps its date in the name.
    if (line.call_date && [svc.name, svc.nameFr].some(n => line.service_name === `${n} · ${line.call_date}`)) out.service_name = `${want.service_name} · ${line.call_date}`
    if ([svc.description, svc.descriptionFr].includes(line.description)) out.description = want.description
    if (svc.id === 'phone-support') {
      // An untouched breakdown follows the language; an edited one stays as typed.
      const minutes = parseInt(line.description, 10)
      const rates = line.phone_rates || {}
      if ([phoneDescription(minutes, 'en', rates), phoneDescription(minutes, 'fr', rates)].includes(line.description)) out.description = phoneDescription(minutes, lang, rates)
    }
    return out
  })
}
