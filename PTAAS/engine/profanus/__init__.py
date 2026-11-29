"""Profanus engine.

O import de `race` e de proposito: ele registra o verificador `race_lost` no witness, e o E4
precisa dele para reexecutar um testemunho de corrida mesmo quando a etapa E3d veio da cache
de uma retoma (nesse caso o modulo da etapa nao e importado).
"""
from . import race as _race  # noqa: F401  — registra o verificador race_lost
