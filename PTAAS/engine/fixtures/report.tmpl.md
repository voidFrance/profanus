# Relatório de verificação — {{asset}}

<!-- template versionado do Profanus; os blocos marcados são obrigatórios -->

## Sumário
{{summary_3_paragraphs}}

## Achados
{{#findings}}
### {{id}} — {{title}}
- Severidade: {{severity}} (CVSS {{cvss}}) · Confiança: {{confidence}}
- CWE: {{cwe}} · CVE: {{cve}} · Endpoint: {{endpoint}}
- Evidência: {{evidence}}
- Impacto: {{impact}}
- Correção: {{remediation}}
- Reproduzir: `{{repro_command}}`
{{/findings}}

## Cobertura
| etapa | ferramenta | testado | saltado | nota |
|---|---|---|---|---|
{{coverage_rows}}

## Metodologia
{{methodology}}
