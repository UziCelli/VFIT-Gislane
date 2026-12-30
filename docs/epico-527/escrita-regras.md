# Gate para abrir a escrita do aluno (`maquinas`)

[Índice](README.md) · [Plano da escrita](escrita.md) · **Nada implementado. A escrita está bloqueada.**

1. **Procedência:** o aluno já controla as cargas e a cópia do treino na criação. Um aparelho válido na forma ainda não prova de onde veio.
2. **Registro concluído:** se as regras recusarem `maquinas`, cai junto a carga da mesma gravação, inclusive a da fila offline.
3. **Opções, a decidir pela Astra:**
   - **A.** Recusar mudança do campo em registro concluído, e o escritor não manda o campo nesse caso. Risco: treino concluído em outro aparelho, com fila offline pendente.
   - **B.** Gravar o aparelho separado da carga: a recusa não derruba a carga; o leitor confere o kg, e valor ausente vira legado.
   - **C.** Aceitar na leitura só procedência verificável (aparelho da cópia do treino ou do ajuste do coach); o resto é `desconhecida`.

   **Recomendação:** C na leitura, mais limite de forma e tamanho nas regras.
4. **Remoção não é detectável na leitura:** remover o campo inteiro, ou todas as séries de um exercício (sobra `{}`), cai no aparelho da cópia do treino. Por isso a remoção precisa ser tratada nas regras antes de abrir a escrita.
5. **Testes exigidos:** malformado, remoção, alteração depois de concluído, outro aluno, coach, app antigo e as duas marcas (o `firestore.rules` é um só).
