# Demo das Primitivas (`components/ui`)

```tsx
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Toggle } from "@/components/ui/toggle";
import { Tabs } from "@/components/ui/tabs";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

export function PrimitivesDemo() {
  return (
    <div className="space-y-6 bg-ink p-6 text-text">
      <div className="flex gap-3">
        <Button variant="primary">Executar</Button>
        <Button variant="outline" loading>Validando</Button>
        <Button variant="ghost">Cancelar</Button>
      </div>

      <Field
        label="Alvo"
        placeholder="https://api.exemplo.com"
        error="Domínio não verificado"
      />

      <Toggle
        checked={true}
        onCheckedChange={() => {}}
        label="Modo contínuo"
      />

      <Tabs
        value="resumo"
        onValueChange={() => {}}
        items={[
          { id: "resumo", label: "Resumo", content: <p>2 achados críticos.</p> },
          { id: "evidencias", label: "Evidências", content: <p>Logs anexados.</p> },
        ]}
      />

      <Table>
        <Thead>
          <Tr>
            <Th>ID</Th>
            <Th>Severidade</Th>
            <Th>Endpoint</Th>
          </Tr>
        </Thead>
        <Tbody>
          <Tr>
            <Td>F-001</Td>
            <Td><Badge severity="crit">CRIT</Badge></Td>
            <Td>/v1/auth/token</Td>
          </Tr>
        </Tbody>
      </Table>

      <Dialog open={false} onClose={() => {}} title="Confirmar execução">
        <p className="font-mono text-sm text-text-dim">
          Iniciar varredura no ativo verificado?
        </p>
      </Dialog>
    </div>
  );
}
```
