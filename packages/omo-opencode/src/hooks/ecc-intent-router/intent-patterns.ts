/**
 * Intent table for the deterministic ECC skill router.
 *
 * Order is priority: the router takes the first match, so the most specific
 * intents must stay above the general ones (security outranks implement).
 * Each entry carries an English and a Spanish pattern set.
 *
 * A bare domain noun is not an intent (Oracle M1). `token`, `auth`,
 * `injection`, `migration`, `merge`, `fails`, `approach`, `rename` and
 * `container` all show up in ordinary requests that must stay unrouted, so
 * every trigger below is anchored either to an action (verb + object inside
 * one clause) or to a multi-word phrase that names the task. The 8 frozen
 * neutral prompts in router.test.ts are the invariant that keeps it so:
 * widening a trigger back to a bare noun breaks them.
 */
export interface EccIntentPattern {
  readonly intent: string
  readonly skill: string
  readonly patterns: readonly RegExp[]
}

export const ECC_INTENT_PATTERNS: readonly EccIntentPattern[] = [
  {
    intent: "security",
    skill: "security-review",
    patterns: [
      // A security verb followed by a security object in the same clause:
      // "check for injection", "validate the auth token". The object alone
      // ("the token budget") is not a request to review security.
      /\b(check|review|audit|scan|validate|harden|fix|patch|prevent|sanitize|rotate|escape|leak)\b[^.?!\n]{0,40}\b(security|auth|authentication|authorization|token|secret|credential|vulnerabilit\w*|xss|csrf|injection|encrypt\w*)\b/i,
      // An auth object named together with the property being asked about.
      /\b((auth|authentication|authorization) (token|flow|middleware)|token)\s+(validation|rotation|storage|handling|review|hardening)\b/i,
      /\b(security (review|audit|scan)|vulnerability (scan|audit|review)|threat model)\b/i,
      /\b(revisa|audita|valida|comprueba|corrige|protege|sanea|cifra|rota)\b[^.?!\n]{0,40}\b(seguridad|autenticaci[oó]n|autorizaci[oó]n|contrase[nñ]a|token|credencial\w*|vulnerab\w*|inyecci[oó]n|xss|csrf)\b/i,
      /\b(revisi[oó]n de seguridad|auditor[ií]a de seguridad|vulnerabilidad\w*)\b/i,
    ],
  },
  {
    intent: "migration",
    skill: "database-migrations",
    patterns: [
      // "add a migration note" is documentation about a migration, not a
      // migration task, so the noun has to name the work itself.
      /\b(write|create|add|apply|run|generate|plan|draft)\s+(a |an |the )?(new )?(database |schema |sql )?migration\b(?!\s*(note|log|guide|doc|comment|entry))/i,
      /\b(alter table|schema (change|migration)|backfill (the|a) \w+)\b/i,
      /\b(escribe|crea|agrega|a[nñ]ade|aplica|corre|ejecuta|genera|planifica|prepara|necesito)\b[^.?!\n]{0,30}\b(migraci[oó]n|migrar)\b(?!\s*(nota|log|gu[ií]a))/i,
    ],
  },
  {
    intent: "performance",
    skill: "benchmark-optimization-loop",
    patterns: [
      /\b(performance|latency|slow|optimi[sz]e|optimi[sz]ation|throughput|memory leak|profil(e|ing)|bottleneck|benchmark)\b/i,
      /\b(rendimiento|lento|optimiz\w*|cuello de botella|perfil\w*( de)? rendimiento)\b/i,
    ],
  },
  {
    intent: "api-design",
    skill: "api-design",
    patterns: [
      /\b(api design|rest(ful)? (api|endpoint)|graphql (schema|api)|openapi|api contract|design (a|an|the) (rest )?(api|endpoint|schema))\b/i,
      /\b(endpoint (de|para|del|rest)|dise[nñ][oa] (una|la) api)\b/i,
    ],
  },
  {
    intent: "infra",
    skill: "docker-patterns",
    patterns: [
      // A "container" is not automatically a Docker question: the dependency
      // injection container is a plain refactor subject.
      /\b(docker|dockerfile|docker-compose|compose (file|yml|yaml)|kubernetes|k8s|helm chart|container image|containerize|podman)\b/i,
      /\b(imagen de docker|contenedor(es)? de (la )?aplicaci[oó]n|despliegue en kubernetes)\b/i,
    ],
  },
  {
    intent: "frontend",
    skill: "frontend-patterns",
    patterns: [
      /\b(react|next\.?js|component|css|tailwind|frontend|jsx|tsx)\b/i,
      /\b(componente|componentes|interfaz de usuario|estilos)\b/i,
    ],
  },
  {
    intent: "debug",
    skill: "agent-introspection-debugging",
    patterns: [
      // "the build fails" is a status report; a debug request names the
      // artifact to inspect (stack trace, reproduction, crash site).
      /\b(stack trace|traceback|reproduc(e|tion) (the|this) (bug|error|issue|failure)|debug (the|this)|crash(es|ed)? (on|with|in)|error message says|regression (in|from))\b/i,
      /\b(depurar|traza de pila|falla (al|cuando)|reproduce (el|este) (error|fallo))\b/i,
    ],
  },
  {
    intent: "verify-completion",
    skill: "verification-loop",
    patterns: [
      /\b(i'?m done|we'?re done|everything is done|all done|everything works|it works now|all set|ready to ship|double.?check (that|it|the)|confirm (that )?(it|the feature) works)\b/i,
      /\b(ya termin[eé]|verifica (que|si)|comprueba (que|si)|todo listo|ya funciona)\b/i,
    ],
  },
  {
    intent: "refactor",
    skill: "change-impact",
    patterns: [
      // "refactor" and "rename" are ordinary dev verbs; change-impact needs a
      // request about the blast radius, not any edit that happens to rename.
      /\b(change impact|impact analysis|blast radius|what (else )?(uses|depends on|imports) (this|the) (function|module|class|component|file|symbol)|who (else )?calls|refactor (this|the) (?:\w+ ){0,2}(module|function|class|component|file|service|helper)|extract (a|the) (?:\w+ ){0,1}(helper|module|function))\b/i,
      /\b(impacto del cambio|an[aá]lisis de impacto|qui[eé]n (usa|llama)|refactoriza (este|el) (?:\w+ ){0,2}(m[oó]dulo|m[eé]todo|clase|servicio))\b/i,
    ],
  },
  {
    intent: "plan",
    skill: "blueprint",
    patterns: [
      // "what approach did we take" asks for history, not for a plan.
      /\b(plan (the|a|an) (approach|architecture|implementation|migration|release|work|refactor)|architecture (plan|design|review)|design (the|a|an) (architecture|system|schema)|implementation plan|roadmap|blueprint)\b/i,
      /\b(planifica\w*|dise[nñ][oa] (la|una) arquitectura|enfoque de implementaci[oó]n|hoja de ruta)\b/i,
    ],
  },
  {
    intent: "docs",
    skill: "documentation-lookup",
    patterns: [
      /\b(documentation|docs|readme|jsdoc|api docs|document (the|this) (api|module|endpoint))\b/i,
      /\b(documentaci[oó]n|documenta (la|el) (api|m[oó]dulo))\b/i,
    ],
  },
  {
    intent: "release",
    skill: "deployment-patterns",
    patterns: [
      /\b(deploy (the|this|that|to)|deployment (to|of)|release (the|this|to)|rollback|canary (rollout|deploy)|publish (the|a|this))\b/i,
      /\b(despliega\w*|despliegue (a|en)|publica (la|el) (versi[oó]n|release)|lanzamiento)\b/i,
    ],
  },
  {
    intent: "review",
    skill: "delivery-gate",
    patterns: [
      // "resolve the merge conflicts" is not a review: the review object has
      // to be the change itself.
      /\b(code review|review (this|the|my) (pr|pull request|diff|change|patch)|pull request|merge (this )?(pr|branch|request)|ready to merge)\b/i,
      /\b(revisa (este|el|mi) (pr|pull request|cambio)|pull request)\b/i,
    ],
  },
  {
    intent: "research",
    skill: "deep-research",
    patterns: [
      /\b(research (the|this|available)|investigate (the|this|how)|compare (the|these|them|options)|find out (how|what|whether)|explore (the )?options|survey (the|available))\b/i,
      /\b(investiga (el|la|los|c[oó]mo)|compara (las|los|opciones)|explora (las )?opciones)\b/i,
    ],
  },
  {
    intent: "onboarding",
    skill: "codebase-onboarding",
    patterns: [
      /\b(unfamiliar|how does (this|the) (codebase|repo) work|walk me through (the|this) (code|codebase|repo)|new to (this|the) (codebase|repo))\b/i,
      /\b(no conozco (el|este) (c[oó]digo|repo)|c[oó]digo base|recorre (el|este) c[oó]digo)\b/i,
    ],
  },
  {
    intent: "implement",
    skill: "tdd-workflow",
    patterns: [
      // The verb needs an object ("implement a rate limiter"); "the build
      // fails" is a different verb usage and stays unrouted.
      /\b(implement|develop|scaffold)\s+\w+|\b(build|create|write)\s+(a|an|the|this)\s+\w+/i,
      /\b(implementa\w*|desarrolla\w*|construye|crea)\b/i,
    ],
  },
]
