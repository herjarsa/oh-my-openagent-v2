/**
 * Intent table for the deterministic ECC skill router.
 *
 * Order is priority: the router takes the first match, so the most specific
 * intents must stay above the general ones (security outranks implement).
 * Each entry carries an English and a Spanish pattern set.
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
      /\b(security|auth|authentication|authorization|token|secret|credential|vulnerab\w*|xss|csrf|injection|sanitiz\w*|encrypt\w*)\b/i,
      /\b(seguridad|autenticaci[oó]n|autorizaci[oó]n|contrase[nñ]a|credencial\w*|vulnerab\w*|inyecci[oó]n|cifr\w*)\b/i,
    ],
  },
  {
    intent: "migration",
    skill: "database-migrations",
    patterns: [
      /\b(migration|migrations|alter table|schema change|backfill)\b/i,
      /\b(migraci[oó]n|migraciones|migrar\w*|esquema de base)\b/i,
    ],
  },
  {
    intent: "performance",
    skill: "benchmark-optimization-loop",
    patterns: [
      /\b(performance|latency|slow|optimi[sz]e|optimi[sz]ation|throughput|memory leak|profil(e|ing))\b/i,
      /\b(rendimiento|lento|optimiz\w*|cuello de botella)\b/i,
    ],
  },
  {
    intent: "api-design",
    skill: "api-design",
    patterns: [
      /\b(api design|rest endpoint|graphql|openapi|endpoint|api contract)\b/i,
      /\b(dise[nñ][oa] (una|la) api|endpoint)\b/i,
    ],
  },
  {
    intent: "infra",
    skill: "docker-patterns",
    patterns: [
      /\b(docker|dockerfile|compose|container|kubernetes|k8s|helm)\b/i,
      /\b(contenedor|contenedores)\b/i,
    ],
  },
  {
    intent: "frontend",
    skill: "frontend-patterns",
    patterns: [
      /\b(react|next\.?js|component|css|tailwind|frontend|ui)\b/i,
      /\b(componente|componentes|interfaz|estilos)\b/i,
    ],
  },
  {
    intent: "debug",
    skill: "agent-introspection-debugging",
    patterns: [
      /\b(bug|error|fails?|failing|broken|stack trace|reproduce|regression)\b/i,
      /\b(falla|fallo|roto|rota|depurar|reproduc\w*)\b/i,
    ],
  },
  {
    intent: "verify-completion",
    skill: "verification-loop",
    patterns: [
      /\b(done|finished|completed|it works|all set|ready to ship|verify|double.?check)\b/i,
      /\b(listo|terminado|termin[eé]|ya funciona|verifica|comprueba)\b/i,
    ],
  },
  {
    intent: "refactor",
    skill: "change-impact",
    patterns: [
      /\b(refactor|rewrite|restructure|rename|extract)\b/i,
      /\b(refactoriz\w*|reescrib\w*|reestructur\w*|renombr\w*)\b/i,
    ],
  },
  {
    intent: "plan",
    skill: "blueprint",
    patterns: [
      /\b(plan|design|architect\w*|blueprint|approach|roadmap)\b/i,
      /\b(planifica\w*|dise[nñ]\w*|arquitect\w*|enfoque)\b/i,
    ],
  },
  {
    intent: "docs",
    skill: "documentation-lookup",
    patterns: [
      /\b(documentation|docs|readme|jsdoc|api docs)\b/i,
      /\b(documentaci[oó]n|documenta\w*)\b/i,
    ],
  },
  {
    intent: "release",
    skill: "deployment-patterns",
    patterns: [
      /\b(deploy|deployment|release|rollback|canary|publish)\b/i,
      /\b(desplieg\w*|publicar|lanzamiento)\b/i,
    ],
  },
  {
    intent: "review",
    skill: "delivery-gate",
    patterns: [
      /\b(code review|review (this|the) (pr|diff|change)|pull request|merge)\b/i,
      /\b(revisa|revisi[oó]n|pull request)\b/i,
    ],
  },
  {
    intent: "research",
    skill: "deep-research",
    patterns: [
      /\b(research|investigate|compare|find out|explore options)\b/i,
      /\b(investiga\w*|compara\w*|explora\w*)\b/i,
    ],
  },
  {
    intent: "onboarding",
    skill: "codebase-onboarding",
    patterns: [
      /\b(unfamiliar|how does (this|the) (codebase|repo)|walk me through the code(base)?)\b/i,
      /\b(c[oó]digo base|no conozco)\b/i,
    ],
  },
  {
    intent: "implement",
    skill: "tdd-workflow",
    patterns: [
      /\b(implement|add (a )?(feature|endpoint|command)|build|create|write code|develop)\b/i,
      /\b(implementa\w*|agrega\w*|a[nñ]ade\w*|construye|desarrolla\w*|crea)\b/i,
    ],
  },
]
