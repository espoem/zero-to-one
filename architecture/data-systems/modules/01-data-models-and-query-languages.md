# Module 01: Data Models and Query Languages

Data models represent the fundamental abstraction through which software engineers structure, conceptualize, and query information. Every operational system is built upon layers of data modeling: hardware registers model byte sequences, operating systems model files and virtual memory, storage engines model disk pages and log records, and database management systems model relations, documents, or graphs. The choice of data model dictates the mathematical properties of queries, the hardware access patterns during execution, and the cognitive overhead of evolving application schemas over time.

---

## 1. Formal Foundations: Relational Algebra and Relational Calculus

<a id="relational-algebra-formal-algebraic-primitives"></a>

The relational data model, introduced by Edgar F. Codd in 1970, grounds data representation in first-order predicate logic and set theory. A relation $R$ is mathematically defined as a subset of the Cartesian product of $n$ attribute domains:

$$R \subseteq D_1 \times D_2 \times \dots \times D_n$$

An element of $R$ is an $n$-tuple $(v_1, v_2, \dots, v_n)$ where each value $v_i$ belongs to domain $D_i$. In relational theory, relations are unordered sets of unique tuples, though practical SQL implementations adopt bag (multiset) semantics permitting duplicate rows unless constrained by unique indexes.

```mermaid
graph TD
    subgraph Core Relational Operators
        A["Input Relations: R, S"] --> B["Selection: σ_P(R)"]
        A --> C["Projection: π_A(R)"]
        A --> D["Cartesian Product: R × S"]
        A --> E["Set Union: R ∪ S"]
        A --> F["Set Difference: R - S"]
        A --> G["Rename: ρ_N(R)"]
    end
    B --> H["Query Optimization Engine"]
    C --> H
    D --> H
    H --> I["Physical Execution Plan (Volcano Iterator)"]
```

### The Six Primitive Operators of Codd's Relational Algebra

Relational algebra is a procedural query language consisting of six primitive operators that accept one or two relations as input and produce a new relation as output:

1. **Selection ($\sigma\_\varphi(R)$)**: Extracts tuples from relation $R$ that satisfy propositional logic predicate $\varphi$. In first-order logic:

$$\sigma_\varphi(R) = \{ t \in R \mid \varphi(t) \}$$

2. **Projection ($\pi\_{A_1, \dots, A_k}(R)$)**: Produces a relation containing only the specified attribute subset $\{A_1, \dots, A_k\}$, removing duplicate tuples under set semantics:

$$\pi_{A_1, \dots, A_k}(R) = \{ (t.A_1, \dots, t.A_k) \mid t \in R \}$$

3. **Cartesian Product ($R \times S$)**: Yields the cross product pairing every tuple in relation $R$ with every tuple in relation $S$:

$$R \times S = \{ t \circ s \mid t \in R \land s \in S \}$$

4. **Set Union ($R \cup S$)**: Merges two union-compatible relations having identical attribute arity and matching domains:

$$R \cup S = \{ t \mid t \in R \lor t \in S \}$$

5. **Set Difference ($R - S$)**: Computes the set of tuples present in $R$ but absent in $S$:

$$R - S = \{ t \mid t \in R \land t \notin S \}$$

6. **Rename ($\rho\_{S(B_1, \dots, B_n)}(R)$)**: Alters the relational identifier and attribute names without modifying the underlying data tuples.

Derived operators such as Natural Join ($R \bowtie S$), Theta Join ($R \bowtie_\theta S$), and Relational Division ($R \div S$) are compositions of these six primitives. A database query language is formally termed **relationally complete** if it expresses at least the full expressive power of Codd's relational algebra.

### Relational Calculus and Codd's Equivalence Theorem

While relational algebra provides procedural expressions describing _how_ to evaluate a result, Relational Calculus provides declarative expressions describing _what_ properties the result must satisfy. Relational calculus exists in two formulations:

- **Tuple Relational Calculus (TRC)**: Evaluates expressions of the form $\{ t \mid P(t) \}$, where $t$ is a tuple variable and $P(t)$ is a first-order predicate formula containing existential ($\exists$) or universal ($\forall$) quantifiers.
- **Domain Relational Calculus (DRC)**: Evaluates expressions of the form $\{ \langle x_1, x_2, \dots, x_n \rangle \mid P(x_1, x_2, \dots, x_n) \}$, where variables range over attribute domains.

Codd's Equivalence Theorem establishes that safe expressions in Tuple Relational Calculus, Domain Relational Calculus, and Relational Algebra possess identical expressive power. This theoretical equivalence allows declarative SQL queries to be translated into relational algebra expression trees, which cost-based query optimizers rewrite via algebraic equivalence rules:

$$\sigma_{\varphi_1 \land \varphi_2}(R) \equiv \sigma_{\varphi_1}(\sigma_{\varphi_2}(R))$$

$$\sigma_{\varphi}(R \bowtie S) \equiv (\sigma_{\varphi}(R)) \bowtie S \quad \text{if } \varphi \text{ references only attributes of } R$$

---

## 2. Normalization Theory: Functional Dependencies to BCNF

<a id="functional-dependencies-and-normal-forms-1nf-through-bcnf"></a>

Normalization is the mathematical decomposition of relations to eliminate data redundancy, prevent update anomalies (insert, delete, and update anomalies), and preserve data integrity through functional dependency constraints.

### Functional Dependencies and Armstrong's Axioms

Given relation schema $R$, a functional dependency $X \to Y$ (where $X, Y \subseteq R$) asserts that whenever two tuples $t_1, t_2 \in R$ agree on attribute set $X$, they must identically agree on attribute set $Y$:

$$\forall t_1, t_2 \in R, \quad (t_1[X] = t_2[X]) \implies (t_1[Y] = t_2[Y])$$

The closure of a set of functional dependencies $F$, denoted $F^+$, is derived using **Armstrong's Axioms**:

- **Reflexivity**: If $Y \subseteq X$, then $X \to Y$.
- **Augmentation**: If $X \to Y$, then $XZ \to YZ$ for any attribute set $Z$.
- **Transitivity**: If $X \to Y$ and $Y \to Z$, then $X \to Z$.

Secondary inference rules derived directly from Armstrong's Axioms include Union ($X \to Y \land X \to Z \implies X \to YZ$), Decomposition ($X \to YZ \implies X \to Y \land X \to Z$), and Pseudotransitivity ($X \to Y \land WY \to Z \implies WX \to Z$).

```mermaid
graph TD
    subgraph Normalization Hierarchy
        A["1NF: Atomic Scalar Domains (No Repeating Groups)"]
        B["2NF: 1NF + No Partial Key Dependencies"]
        C["3NF: 2NF + No Transitive Dependencies on Non-Keys"]
        D["BCNF: Every Non-Trivial X → Y Has Superkey X"]
        E["4NF: BCNF + No Non-Trivial Multivalued Dependencies"]
        F["5NF (PJNF): 4NF + No Non-Trivial Join Dependencies"]
        A --> B
        B --> C
        C --> D
        D --> E
        E --> F
    end
```

In terms of the set of compliant relations satisfying each constraint level: $$\text{5NF} \subset \text{4NF} \subset \text{BCNF} \subset \text{3NF} \subset \text{2NF} \subset \text{1NF}$$

### The Normal Form Spectrum

| Normal Form | Formal Definition / Violation Condition | Mechanical Significance |
| :-- | :-- | :-- |
| **First Normal Form (1NF)** | All attribute domains contain only atomic, indivisible scalar values; relation contains no repeating groups or nested array attributes. | A rule of the logical model: one column holds one value of its domain, so queries can compare, join and constrain that value. It guarantees no storage layout. |
| **Second Normal Form (2NF)** | Relation is in 1NF, and no non-prime attribute is functionally dependent on a proper subset of any candidate key (no partial key dependencies). | Prevents data duplication when tables utilize composite candidate keys. |
| **Third Normal Form (3NF)** | Relation is in 2NF, and for every non-trivial functional dependency $X \to Y$, either $X$ is a superkey or $Y$ is a prime attribute (part of a candidate key). | Eliminates transitive functional dependencies ($X \to Z$ mediated through non-key $Y$). |
| **Boyce-Codd Normal Form (BCNF)** | For every non-trivial functional dependency $X \to Y$ in $F^+$, $X$ must be a superkey of $R$. | Completely eliminates redundancy attributable to functional dependencies. Unlike 3NF, BCNF decomposition may not always preserve all functional dependencies. |
| **Fourth Normal Form (4NF)** | For every non-trivial multivalued dependency (MVD) $X \twoheadrightarrow Y$ on $R$, $X$ must be a superkey of $R$. | Eliminates independent multi-valued facts from multiplying Cartesian products inside tuples. |
| **Fifth Normal Form (5NF / PJNF)** | Every non-trivial join dependency $\Join[R_1, \dots, R_n]$ on $R$ is implied by the candidate keys of $R$. | Guarantees lossless reconstruction without cyclic join anomalies across $n$-way decompositions. |

### Lossless-Join Decomposition and Dependency Preservation

Decomposing relation $R$ into subrelations $R_1, R_2$ with attribute sets $A(R_1), A(R_2)$ is a **lossless-join decomposition** if and only if:

$$A(R_1) \cap A(R_2) \to A(R_1) \quad \text{or} \quad A(R_1) \cap A(R_2) \to A(R_2)$$

That is, the common attributes must form a superkey for at least one of the decomposed relations. If this condition fails, joining $R_1$ and $R_2$ produces spurious false tuples not present in the original relation $R$.

### From Dependencies to Tables

The definitions above test a design. The steps below produce one. The input is a set of attributes $R$ and a set $F$ of functional dependencies.

A dependency comes from the rules of the business, for example "a course has one teacher". Rows can disprove a rule: two rows with the same course and different teachers are a counterexample. Rows can never prove it, because the next row can break it.

#### 1. Attribute closure

The closure $X^+$ is the set of all attributes that follow from $X$ under $F$. It answers two questions without building $F^+$: $X \to Y$ follows from $F$ if and only if $Y \subseteq X^+$, and $X$ is a superkey if and only if $X^+ = R$.

<!-- algorithm: ATTRIBUTE_CLOSURE lib=../examples/lib/normal-forms.ts#attributeClosure -->

```text
ATTRIBUTE_CLOSURE(X, F)
1  closure ← X
2  waiting ← F
3  repeat
4      // invariant: closure contains X, and every attribute in it follows from X
5      ready ← the dependencies Y → Z of waiting with Y ⊆ closure
6      for each Y → Z in ready do add Z to closure
7      remove ready from waiting
8  until ready is empty
9  return closure
```

**Optimizations:**

- Removing a used dependency (line 7) bounds the work: each dependency adds its right side once. The loop still reads the waiting dependencies again in each round, so the time grows with the square of the size of $F$ in the worst case.
- A counter for each dependency of how many left attributes are still missing, and a list of dependencies for each attribute, make the time linear in the size of $F$. They need extra memory and do not pay off for schemas of this size.

#### 2. Candidate keys

A candidate key is a minimal set whose closure is $R$. An attribute that never stands on a right side follows from nothing else, so it belongs to every key. Start with these attributes. If their closure is $R$, they are the only key. Otherwise add other attributes, smallest sets first, and skip each set that contains a key already found. An attribute of any key is a **prime** attribute.

#### 3. Testing the normal forms

For the relation $R$ with the dependencies $F$:

- **BCNF:** each non-trivial dependency of $F$ has a superkey on the left.
- **3NF:** each non-trivial dependency of $F$ has a superkey on the left, or adds only prime attributes.
- **2NF:** for each key, the closure of each proper part of it holds no non-prime attribute.

For the whole of $R$, testing the listed dependencies is enough for BCNF and 3NF. **For a decomposed table it is not.** A part must be tested against the dependencies projected from $F^+$: all $X \to Y$ that follow from $F$ and use only attributes of the part. Take $R(A,B,C,D,E)$ with $A \to B$ and $BC \to D$. The part $(A,C,D,E)$ contains no listed dependency and looks clean. But $(AC)^+ = ABCD$, so $AC \to D$ holds in the part, $AC$ is not a key of it, and BCNF is broken. The closure of $AC$ grows in two rounds and stops before $E$:

```mermaid
flowchart LR
    R0["start<br/>A, C"] -->|"A → B"| R1["round 1<br/>A, B, C"]
    R1 -->|"BC → D"| R2["round 2<br/>A, B, C, D"]
    R2 -->|"no rule adds E"| R4["in the part (A, C, D, E):<br/>AC → D, but AC is no key"]
    class R4 bad
    classDef bad fill:#fef2f2,stroke:#dc2626,color:#991b1b
```

A practical test needs no list of $F^+$: for each set $X$ inside the part, compute $X^+$ under all of $F$ and keep only the attributes of the part.

#### 4. Decomposition into BCNF

Find a set $X$ that determines another attribute of a table, but not the whole table. Split the table into what $X$ determines, and $X$ with the rest. The two tables share $X$, and $X$ is a superkey of the first one, so the split is lossless. Repeat until no table has such a set.

<!-- algorithm: BCNF_DECOMPOSE lib=../examples/lib/normal-forms.ts#decomposeBcnf -->

```text
BCNF_DECOMPOSE(R, F)
1  parts ← empty; open ← the list (R)
2  while open is not empty do
3      // invariant: the sets in parts and open join back to R without extra rows
4      S ← remove the first set from open
5      for each X ⊂ S, smallest first, do
6          C ← ATTRIBUTE_CLOSURE(X, F) ∩ S
7          if C ≠ X and C ≠ S then
8              put C and X ∪ (S − C) at the front of open, and go to line 2
9      add S to parts
10 return parts without duplicates and without the sets contained in a larger part
```

**Optimizations:**

- Taking the whole of $C$ in one split (line 8), not one right-side attribute, gives fewer tables and fewer rounds.
- Testing only the listed dependencies would be much faster than line 5, but it is wrong for a part, as shown above.
- Line 5 reads up to $2^{\lvert S \rvert}$ sets. This is acceptable for a design tool and a handful of columns, not for hundreds.

#### 5. Synthesis into 3NF

Decomposition can lose a dependency. The classic case is (student, course, teacher) with (student, course) $\to$ teacher and teacher $\to$ course: a teacher teaches one course. The keys are (student, course) and (student, teacher), so all attributes are prime and the table is in 3NF. It is not in BCNF. The BCNF result is (course, teacher) and (student, teacher). No table holds both student and course, so no single-table constraint stops a student from having two teachers of one course. An example with rows: each table accepts its rows, because no key repeats, but the join breaks the rule.

| (course, teacher), key teacher | (student, teacher), key both | Join (student, course, teacher) |
| :-- | :-- | :-- |
| DB, Ada | Eva, Ada | Eva, DB, Ada |
| DB, Codd | Eva, Codd | Eva, DB, Codd: a second teacher of DB for Eva |

**Synthesis** builds 3NF tables from the dependencies instead. It first reduces $F$ to a **minimal cover**: an equivalent set with one attribute on each right side, no unnecessary attribute on a left side, and no dependency that follows from the others. Then it makes one table for each left side.

<!-- algorithm: SYNTHESIZE_3NF lib=../examples/lib/normal-forms.ts#synthesize3nf -->

```text
SYNTHESIZE_3NF(R, F)
1  G ← F with one attribute on each right side, without trivial ones, in a fixed order
2  for each X → A in G do
3      for each B ∈ X do
4          // invariant: G implies the same dependencies as F
5          if A ∈ ATTRIBUTE_CLOSURE(X − {B}, G) then remove B from X
6  for each X → A in G do
7      // invariant: G implies the same dependencies as F
8      if A ∈ ATTRIBUTE_CLOSURE(X, G − {X → A}) then remove X → A from G
9  parts ← one set X ∪ {all A with X → A in G} for each left side X of G
10 if no part has the closure R then add one candidate key of R to parts
11 return parts without duplicates and without the sets contained in a larger part
```

**Optimizations:**

- Reducing left sides (lines 2 to 5) before removing dependencies (lines 6 to 8) is required, not only faster. In the other order a redundant dependency can stay.
- One table for each left side, not one for each dependency, gives fewer tables and joins.
- The fixed order in line 1 makes the result repeatable. $F$ can have several minimal covers, and another order can give another correct design.

The result is lossless, keeps every dependency and is in 3NF. Prefer it when the database must enforce each rule with a key on one table. Prefer BCNF when the redundancy that 3NF keeps costs more than checking a lost rule in another way, for example in a serializable transaction.

#### Worked example

A school keeps one wide table (room, slot, course, teacher, phone). The rules are: a room holds one course in a time slot, a course has one teacher and one phone for questions, and that phone is the phone of the teacher. So $F$ is (room, slot) $\to$ course, course $\to$ teacher, phone, and teacher $\to$ phone.

1. **Closures.** course$^+$ = course, teacher, phone. (room, slot)$^+$ = all five.
2. **Keys.** room and slot never stand on a right side. Their closure is $R$, so (room, slot) is the only key. The other three attributes are non-prime.
3. **Normal form.** Neither room nor slot determines anything alone, so the table is in 2NF. teacher $\to$ phone has no superkey on the left and adds a non-prime attribute, so it is not in 3NF. The phone of a teacher repeats in each of their lessons.
4. **BCNF.** course determines teacher and phone, so split into (course, teacher, phone) and (room, slot, course). In the first table teacher determines phone, so split it into (teacher, phone) and (course, teacher).
5. **3NF synthesis.** The minimal cover drops course $\to$ phone, because it follows through teacher. It gives the same three tables.

The dependencies as a graph. The dashed arrow is the one that the minimal cover drops. Each solid arrow becomes one table:

```mermaid
flowchart LR
    RS["room, slot"] -->|"table 1"| C["course"]
    C -->|"table 2"| T["teacher"]
    T -->|"table 3"| P["phone"]
    C -.->|"follows from tables 2 and 3"| P
```

The same steps with rows. Ada teaches two courses, so the wide table stores the phone three times:

![A lesson table with four rows repeats the phone of teacher Ada three times; after the split into lesson, course and teacher the phone is stored once](../assets/01-from-one-wide-table-to-three.svg)

| Table                | Key          | Rule that the key enforces        |
| :------------------- | :----------- | :-------------------------------- |
| (room, slot, course) | (room, slot) | a room holds one course in a slot |
| (course, teacher)    | course       | a course has one teacher          |
| (teacher, phone)     | teacher      | a teacher has one phone           |

The rule course $\to$ phone needs no constraint of its own: the last two rules imply it.

#### Limits and code

The number of candidate keys can grow exponentially with the number of attributes, and so can the size of projected dependencies. So finding all keys and projecting dependencies take exponential time in the worst case. Testing whether a table of a decomposition breaks BCNF is NP-complete.

Implementations: [TypeScript](../examples/lib/normal-forms.ts), [Python](../examples/python/lib/normal_forms.py), [Scala](../examples/scala/lib/NormalForms.scala). Tests: [TypeScript](../examples/normal-forms.test.ts), [Python](../examples/python/test_normal_forms.py), [Scala](../examples/scala/NormalForms.test.scala). The tests compare the results with brute force on schemas of up to five attributes.

Sources: [Beeri, Bernstein and Goodman, A sophisticate's introduction to database normalization theory (1978)](https://www.microsoft.com/en-us/research/wp-content/uploads/2020/12/Sophisticates-VLDB1978.pdf) for closure, synthesis, representation and complexity; [Tao, CUHK notes on 3NF](https://www.cse.cuhk.edu.hk/~taoyf/course/bmeg3120/notes/3nf.pdf) for the minimal cover; [Lukáš, VŠB-TUO exercise 12 (Czech)](https://homel.vsb.cz/~luk194/files/_2014-2015/udbs/CV12.pdf) for both algorithms and the Czech terms.

### Higher Normal Forms: 4NF, 5NF, and Denormalization Trade-offs

<a id="higher-normal-forms-4nf-5nf-and-denormalization-tradeoffs"></a>

#### Multivalued Dependencies and Fourth Normal Form (4NF)

A functional dependency $X \to Y$ restricts each $X$-value to exactly one $Y$-value. A **Multivalued Dependency** (MVD), denoted $X \twoheadrightarrow Y$, models independent multi-valued facts. Given relation schema $R$ and attribute sets $X, Y \subseteq R$, let $Z = R \setminus (X \cup Y)$. The MVD $X \twoheadrightarrow Y$ holds on $R$ if and only if for all tuples $t_1, t_2 \in R$ such that $t_1[X] = t_2[X]$, there exists a tuple $t_3 \in R$ such that: $$t_3[X] = t_1[X], \quad t_3[Y] = t_1[Y], \quad t_3[Z] = t_2[Z]$$ Symmetrically, there must also exist $t_4 \in R$ with $t_4[X] = t_1[X], t_4[Y] = t_2[Y], t_4[Z] = t_1[Z]$. Intuitively, $Y$ and $Z$ are conditionally independent given $X$.

**4NF Definition (Fagin 1977):** Relation $R$ is in 4NF with respect to a set of functional and multivalued dependencies if for every non-trivial MVD $X \twoheadrightarrow Y$ (where $Y \nsubseteq X$ and $X \cup Y \neq R$), $X$ is a superkey for $R$.

- **Anomaly Solved:** Storing an author who speaks multiple languages and teaches multiple courses in a single table `(Author, Language, Course)` generates a Cartesian product of tuples for every independent language and course. 4NF decomposes $R$ into `(Author, Language)` and `(Author, Course)`.

#### Join Dependencies and Fifth Normal Form (5NF / PJNF)

A **Join Dependency** (JD), denoted $\Join[R_1, R_2, \dots, R_n]$ where $\bigcup_{i=1}^n R_i = R$, asserts that $R$ can be losslessly reconstructed by joining its projections on $R_1, \dots, R_n$: $$R = \pi_{R_1}(R) \bowtie \pi_{R_2}(R) \bowtie \dots \bowtie \pi_{R_n}(R)$$ An MVD is merely a 2-way join dependency: $X \twoheadrightarrow Y \iff \Join[X \cup Y, X \cup (R \setminus Y)]$.

**5NF (Project-Join Normal Form, Fagin 1979):** Relation $R$ is in 5NF if and only if every non-trivial join dependency on $R$ is implied by the candidate keys of $R$.

- **Symmetric Cyclic Constraints:** 5NF handles 3-way symmetric relationships (e.g. `(Supplier, Part, Project)` where a supplier supplies a part, a project uses a part, and a supplier works on a project, but only certain 3-way combinations are valid). Decomposing into 3 binary tables is lossless only if the 5NF join dependency holds.

### Recursive Query Evaluation: Datalog and Fixed-Point Semantics

<a id="datalog-recursive-query-evaluation"></a>

While standard relational algebra (and non-recursive SQL) cannot express transitive closure (such as traversing an arbitrary-depth graph or bill-of-materials), **Datalog** provides formal declarative recursion grounded in Horn-clause first-order logic.

A Datalog rule has the form: $$\text{Head}(X) \leftarrow \text{Body}_1(X, Y_1), \dots, \text{Body}_k(Y_{k-1}, Z)$$

- **EDB (Extensional Database):** Base relations stored directly in physical storage.
- **IDB (Intensional Database):** Virtual relations defined declaratively by Datalog rules.

#### Fixed-Point Semantics (Knaster-Tarski)

The semantics of a positive Datalog program $P$ is defined via the **Immediate Consequence Operator** $T_P$. Given a database instance $I$, $T_P(I)$ returns the set of all facts that can be inferred by applying one step of the rules in $P$ to facts in $I$.

1. Because positive Datalog rules contain only conjunctions and existential variables (no negation), $T_P$ is **monotonic**: $I \subseteq J \implies T_P(I) \subseteq T_P(J)$.
2. By the Knaster-Tarski Theorem on the complete lattice of relation subsets, $T_P$ has a unique **Least Fixed Point (LFP)**, denoted $T_P^\infty(\emptyset)$: $$I_0 = \emptyset, \quad I_{k+1} = T_P(I_k), \quad T_P^\infty(\emptyset) = \bigcup_{k \ge 0} I_k$$ On finite databases, the fixed point is reached in a finite number of steps ($I_{k+1} = I_k$).

#### Seminaive Evaluation

Naive evaluation evaluates all rules repeatedly over $I_k$, re-deriving already known facts and resulting in $O(k^2)$ redundant tuple evaluations. **Seminaive Evaluation** computes the fixed point incrementally by maintaining differential deltas $\Delta R^{(k)} = R^{(k)} \setminus R^{(k-1)}$:

- At step $k$, each recursive rule must use at least one delta predicate $\Delta R^{(k)}$ from the immediately preceding iteration in its body.
- This ensures no tuple combination is evaluated more than once across iterations, forming the theoretical execution foundation for modern SQL recursive CTEs (`WITH RECURSIVE`).

#### Stratified Negation

When Datalog programs include negation ($\text{not } P(X)$), monotonicity is broken, potentially creating ill-defined or non-deterministic fixed points (e.g. $p \leftarrow \text{not } q$ and $q \leftarrow \text{not } p$).

- **Stratification:** The rule dependency graph (with directed edges $P \to Q$, and negative edges for $\text{not } Q$) must contain **no negative cycles**.
- The rules are partitioned into strata $S_0, S_1, \dots, S_m$ where any negated predicate in stratum $S_i$ is fully computed and finalized in a strictly lower stratum $S_j$ ($j < i$). Each stratum is evaluated to its unique least fixed point sequentially, preserving declarative determinism.

![BCNF Lossless Decomposition and Semi-Naive Datalog Fixed-Point Evaluation](../assets/01-bcnf-and-seminaive-datalog-animated.svg)

_Step-by-step mechanics:_ (1) Detect a non-superkey functional dependency $X \to Y$ (`Instructor -> Course`) and seed $\Delta R^{(0)}$ from base EDB edges. (2) Decompose $R$ into $R_1, R_2$ and evaluate $\Delta R^{(1)} = \Delta R^{(0)} \bowtie \text{Edge} \setminus R^{(0)}$ without re-deriving known tuples. (3) Verify lossless join ($A(R_1) \cap A(R_2) \to A(R_1)$) while advancing $\Delta R^{(2)}$. (4) Reach BCNF compliance and Least Fixed Point $T_P^\infty(\emptyset)$ when $\Delta R^{(3)} = \emptyset$.

---

## 3. Data Model Paradigms: Relational, Document, Graph, and Columnar

Modern data engineering spans multiple foundational paradigms, each optimizing for specific graph topologies, access patterns, and storage layouts.

```mermaid
graph LR
    subgraph Data Access Patterns
        R["Relational: Rigid Tables, Heavy Joins"]
        D["Document: Tree-Structured Self-Contained Aggregates"]
        G["Graph: Highly Connected Pointer Traversal"]
        C["Columnar: Vertically Partitioned Homogeneous Vectors"]
    end
```

### 1. Relational Paradigm

- **Structure**: Tables of tuples, foreign key references, normalized schemas.
- **Query Mechanism**: Declarative relational algebra (SQL). Joins evaluated via nested loops, hash joins, or merge joins.
- **Strengths**: Eliminates data anomalies; enforces referential integrity at the database layer; allows dynamic multi-way ad-hoc joins without predefined navigational paths.
- **Weaknesses**: Join overhead scales with query complexity; object-relational impedance mismatch requires ORMs or mapping layers.

### 2. Document Paradigm (Hierarchical Aggregates)

- **Structure**: Self-contained hierarchical trees (JSON, BSON, Protocol Buffers). Tuples nest child arrays and embedded sub-documents.
- **Locality**: One-to-many relationships are embedded within the same physical disk record. Loading an order and its ten line-items requires a single contiguous disk read rather than multiple indexed relational lookups.
- **Weaknesses**: Many-to-many relationships degenerate. Denormalized data duplicated across documents requires multi-document distributed updates, risking inconsistency under write failures.

### 3. Graph Paradigm (Connected Networks)

- **Structure**: Nodes (entities), Edges (directed relationships), and Properties (key-value attributes).
- **Physical Representation**: Index-free adjacency, where each node maintains direct memory or disk pointers to its incoming and outgoing edges, achieving $O(1)$ traversal per hop regardless of total graph size.
- **Strengths**: Deep recursive traversals (e.g. social graphs, fraud rings, dependency trees, knowledge graphs) execute orders of magnitude faster than multi-table recursive relational joins.

### 4. Columnar / Vectorized Paradigm

- **Structure**: Relations partitioned vertically into columns rather than horizontally into row tuples.
- **Disk Encoding**: Column values are stored contiguously in homogeneous blocks, enabling SIMD execution and high-ratio compression (Run-Length Encoding, Dictionary Encoding, Frame-of-Reference).
- **Strengths**: Ideal for OLAP analytics scanning billions of records across a handful of columns.

---

## 4. Schema-on-Read versus Schema-on-Write

The debate between relational and document models is fundamentally an architectural choice between **schema-on-write** and **schema-on-read**.

```mermaid
sequenceDiagram
    autonumber
    participant App as Application Code
    participant Engine as Database Engine
    participant Disk as Physical Storage

    Note over App, Disk: Schema-on-Write (Relational)
    App->>Engine: INSERT INTO orders VALUES (...)
    Engine->>Engine: Validate Constraints (Types, Nullability, Foreign Keys)
    Engine->>Disk: Write Packed Binary Tuple (Fixed Layout)

    Note over App, Disk: Schema-on-Read (Document / Lakehouse)
    App->>Engine: PUT /orders/123 {"order_id": 123, ...}
    Engine->>Disk: Persist Raw Envelope (JSON / Parquet)
    Engine->>App: Read Query
    App->>App: Parse JSON & Interpret Missing/Changed Fields
```

### Comparative Mechanics

1. **Schema-on-Write (Traditional Relational)**:
   - The database engine validates all incoming data against a catalog schema before persisting bytes to disk.
   - Tuples are packed into dense, fixed-offset binary layouts without storing attribute names per row.
   - Column additions and type alterations require catalog locks and potentially whole-table rewrites or background catalog backfills.

2. **Schema-on-Read (Document Stores & Data Lakes)**:
   - The database treats payloads as untyped byte strings or semi-structured key-value dictionaries, persisting field identifiers alongside values within each record.
   - Application code assumes responsibility for handling missing fields, polymorphic types, and legacy schemas at runtime.
   - Accelerates early prototyping but transfers integrity validation to application code, causing silent data corruption when applications fail to implement comprehensive validation layers.

---

## 5. Then vs Now: Evolution of Data Models

| Architectural Dimension | Classical Approach (1970–1990s) | Intermediate Wave (2000–2010s) | Modern Converged Architecture (2020s–Present) |
| :-- | :-- | :-- | :-- |
| **Dominant Model** | Rigid Relational Tables (Codd 3NF) | Segregated NoSQL (MongoDB, Cassandra, Neo4j) | Converged Multi-Model Relational (PostgreSQL, SQLite, Spanner) |
| **Semi-Structured Data** | Stored as opaque unindexed `TEXT` or `BLOB` strings | Dedicated Document Stores without ACID transactions | Native `JSONB` with binary indexing (GIN, jsonpath) and hybrid SQL queries |
| **Graph Traversal** | Expensive recursive SQL CTEs (`WITH RECURSIVE`) | Dedicated graph engines with custom query languages | Property graph extensions within relational engines (SQL:2023 Property Graph Queries - PGQ) |
| **Vector Embeddings** | Standalone vector databases (Milvus, Pinecone) | External nearest-neighbor libraries (FAISS) | Integrated vector extensions (`pgvector`, native HNSW) collocated with transactional data |
| **Schema Evolution** | Blocking table-level DDL exclusive locks | Unchecked schema-on-read drift | Instant DDL via catalog metadata manipulation (`ADD COLUMN DEFAULT` without rewrite) |

---

## 6. Production Failure Modes and Anti-Patterns

### 1. Unbounded Array Bloat in Document Models

- **Symptom**: Query latency degrades exponentially over time; single-document updates trigger massive disk write amplification and memory eviction.
- **Root Cause**: Embedding one-to-many relationships (e.g. user activity logs or order events) inside an array within a parent document. When the document exceeds the page boundary (e.g. 16MB in MongoDB, or TOAST threshold in PostgreSQL), the storage engine must reallocate, copy, and re-index the entire document across disk pages.
- **Mitigation**: Apply the bucket pattern or split unbounded collections into separate parent-child relations referenced via foreign keys.

### 2. The Relational N+1 Query Cascade

- **Symptom**: Database connection pools exhaust; backend service latency spikes under modest read throughput.
- **Root Cause**: Application ORMs loading a list of $N$ parent records in one query, then executing $N$ separate relational queries to fetch related child entities instead of a single SQL join or multi-key `WHERE parent_id IN (...)` batch.
- **Mitigation**: Utilize eager loading joins, declarative lateral joins, or subquery batching at the ORM layer.

### 3. Graph Traversal Explosion (Supernode Problem)

- **Symptom**: Graph query memory consumption explodes; traversals hang indefinitely.
- **Root Cause**: A path-finding query encounters a "supernode"—a vertex possessing millions of incident edges (e.g. a celebrity account in a social network). Naive breadth-first search attempts to traverse all incident paths.
- **Mitigation**: Implement edge-degree limits, directional pruning, or split supernodes into hierarchical sub-clusters.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: BCNF decomposition dropping cross-column functional dependencies**

- **Naive assumption / failure mode:** Decomposing an address table `(street, city, zip)` strictly into BCNF `(street, zip)` and `(zip, city)` assumes uniqueness on `(street, city) -> zip` remains automatically enforced after the split.
- **Mechanism and observable signal:** Because the determinant `(street, city)` spans two tables, concurrent inserts can commit conflicting zip codes for the same street and city; reconciliation audits detect duplicate `(street, city)` pairs mapped to distinct `zip` rows even though both tables pass single-table unique constraints.
- **Production practice and trade-off:** Retain a dependency-preserving 3NF schema when cross-attribute enforcement is cheaper than multi-table triggers or serializable checks, accepting controlled redundancy in exchange for single-table constraint validation without cross-table join locks.

**Case 2: Non-stratified recursive query rules with cyclic graph rows**

- **Naive assumption / failure mode:** Writing a recursive SQL `WITH RECURSIVE` query or Datalog rule over a hierarchical parent-child table assumes the input graph is a strict DAG and uses `UNION ALL` without visited-path tracking or cycle detection.
- **Mechanism and observable signal:** A single cycle `A -> B -> A` causes non-terminating delta growth; worker memory climbs monotonically, temporary spill files fill disk, and statements abort only when hitting `statement_timeout` or OOM limits.
- **Production practice and trade-off:** Use set-deduplicating `UNION` (or explicit `CYCLE` / path arrays in SQL) and keep negation stratified outside recursive cycles, trading per-row deduplication hash-set memory for guaranteed termination on finite domains.

**Case 3: A key read from sample rows**

- **Naive assumption / failure mode:** Each product code in the current export has one price, so the designer declares product $\to$ price and moves the price into a product table.
- **Mechanism and observable signal:** The business rule was one price per product and country; the first load with a second country fails on the unique constraint or overwrites a price.
- **Production practice and trade-off:** Take dependencies from the owners of the data and use rows only to search for counterexamples; this takes interviews, but a later key change means a migration.

## Expert and Niche Boundary Cases

- **Lossless-join failure via non-superkey intersection — Trigger:** Splitting relation `R` into `R1` and `R2` whose shared attributes neither functionally determine `R1` nor `R2`. **Observable signal:** Re-joining `R1` and `R2` yields strictly more tuples than the original relation (spurious phantom combinations in row-count reconciliation). **Blast radius:** Silent analytical inflation and false foreign-key associations across downstream reports. **Decision/containment rule:** Verify `A(R1) ∩ A(R2) -> A(R1)` or `A(R1) ∩ A(R2) -> A(R2)` before cutting over any vertical table split, and assert row-count equality on shadow joins. Proof: [`../examples/normal-forms.test.ts`](../examples/normal-forms.test.ts) › `"a split on columns that are no key adds rows that were never there"` asserts that joining two such projections of two rows gives four rows.
- **Three-valued NULL logic inverting anti-joins — Trigger:** Executing `WHERE id NOT IN (SELECT fk FROM child)` when even a single `child.fk` row contains SQL `NULL`. **Observable signal:** Query returns zero rows instead of unmatched parents with no runtime error or planner warning. **Blast radius:** Silent omission of cleanup jobs, billing audits, or access revocations relying on negative filters. **Decision/containment rule:** Rewrite anti-joins with `NOT EXISTS` or explicit `IS NOT NULL` guards, and enforce `NOT NULL` on foreign-key columns participating in exclusions. Proof: non-executable — SQL three-valued logic is not modeled in the TypeScript suite in `../examples/`; see [Relational Calculus and Codd's Equivalence Theorem](#relational-calculus-and-codds-equivalence-theorem).
- **Non-stratified negation breaking fixed-point determinism — Trigger:** Defining mutually recursive rules where a predicate depends negatively on itself through an odd cycle in the rule dependency graph. **Observable signal:** Query planner rejects the statement as non-stratifiable or produces order-dependent results under iterative evaluation engines. **Blast radius:** Divergent derived permissions or billing states across query rewrites and engine upgrades. **Decision/containment rule:** Require an acyclic negative-edge dependency graph before materializing recursive rules, partitioning evaluations strictly into ordered strata. Proof: non-executable — no Datalog evaluator lives in `../examples/`; see [Stratified Negation](#stratified-negation).

## Continuity

- **Next module:** [Module 02: Storage Engines: Slotted Pages, B-Trees, and LSM-Trees](02-storage-engines-b-trees-and-lsm.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 1 of 12 on the ordered route; establishes relational theory before physical page layouts.
- **Cross-track ownership:** [postgres · Module 03 §2: Three-Valued Logic (3VL) & The NULL Pitfall](../../../technologies/postgres/modules/03-sql-querying-filtering-and-joins.md#2-three-valued-logic-3vl--the-null-pitfall) owns SQL query composition and 3VL pitfalls; this track owns formal relational algebra, calculus, and normal forms.
- **Cross-track ownership:** [system-design · Module 11 §7.2: Expand-and-Contract Schema Migration Sequence](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#72-expand-and-contract-schema-migration-sequence) owns relational expand-and-contract DDL sequencing; this track owns logical schema modeling and schema-on-write versus schema-on-read.

---

## Interview Drill

<details><summary>1. Why is BCNF strictly stronger than 3NF, and what trade-off occurs when decomposing into BCNF?</summary>

BCNF requires that for _every_ non-trivial functional dependency $X \to Y$, $X$ must be a superkey. 3NF relaxes this requirement by permitting $X$ to not be a superkey _provided_ that every attribute in $Y$ is a prime attribute (part of some candidate key).

The critical trade-off is **dependency preservation**. While any relational schema can be decomposed into 3NF such that the decomposition is both lossless-join and dependency-preserving, decomposing into BCNF is guaranteed to be lossless-join but **may fail to preserve functional dependencies**. When dependencies are lost in BCNF, enforcing integrity across updates requires inter-table joins, negating the performance benefits of normalization.
</details>

<details><summary>2. Explain Codd's Equivalence Theorem and its practical implication in relational query optimizers.</summary>

Codd's Equivalence Theorem proves that safe expressions written in declarative Tuple Relational Calculus, Domain Relational Calculus, and procedural Relational Algebra possess identical expressive power.

In practical database engines, users write declarative SQL queries (grounded in relational calculus). The engine parses this SQL into an abstract syntax tree and lowers it into an initial Relational Algebra plan tree. Because relational algebra possesses algebraic identities (commutativity and associativity of joins, pushdown of selections and projections), the query optimizer can systematically rewrite and cost alternative algebraic plan trees to discover the optimal physical execution plan without altering the declarative semantics specified by the user.
</details>

<details><summary>3. When should an architect choose an embedded document model over a normalized relational model?</summary>

An embedded document model is optimal when:

1. **Access pattern alignment**: The parent entity and its nested children are almost always retrieved and updated together (strong 1-to-few aggregate boundary).
2. **Physical disk locality**: Contiguous disk storage of the aggregate eliminates multiple random I/O index lookups and join processing.
3. **Bounded cardinality**: The child collection has a strictly bounded size (e.g. an address with 2 lines, or an order with a dozen items).

Conversely, normalized relational models are strictly required when child entities have unbounded cardinality, when child entities are queried independently of parents, or when many-to-many relationships exist that would require denormalized duplicate writes across multiple documents.
</details>

<details><summary>4. What causes spurious tuples during relational table decomposition, and how is it mathematically prevented?</summary>

Spurious tuples occur when a table is decomposed into two subrelations along attribute sets that do not share a common candidate key. When the two tables are subsequently joined back together, the absence of a unique constraint causes rows to match with unintended rows, generating phantom records that were never present in the original dataset.

Lossless-join decomposition is mathematically guaranteed if and only if the intersection of the attribute sets of the decomposed relations functionally determines at least one of the full attribute sets:

$$A(R_1) \cap A(R_2) \to A(R_1) \quad \text{or} \quad A(R_1) \cap A(R_2) \to A(R_2)$$
</details>

<details><summary>5. What is index-free adjacency in graph databases, and how does it compare to relational foreign keys?</summary>

In traditional relational databases, traversing a relationship requires consulting an index (e.g. a B-tree lookup on a child foreign key column), which incurs $O(\log N)$ computational cost per hop where $N$ is the total number of rows in the target table.

In a graph engine with **index-free adjacency**, nodes maintain direct memory pointers or physical disk record IDs to their adjacent edges and neighbor nodes. Traversing an edge requires dereferencing an already known pointer in $O(1)$ constant time, completely independent of the total graph size. For multi-hop traversals of depth $k$, graph engines scale as $O(d^k)$ (where $d$ is the average degree of visited nodes), whereas relational joins scale as $O(k \cdot \log N)$.
</details>

<details><summary>6. How do modern multi-model database engines render dedicated document stores obsolete for general web workloads?</summary>

Modern relational engines (e.g. PostgreSQL, SQLite, Spanner) incorporate binary JSON types (`JSONB`) with decomposed binary storage, specialized index operator classes (GIN path indexing), and standard SQL/JSON path syntax (`jsonb_path_query`).

This architecture provides the document model's schema flexibility and hierarchical aggregate locality within specific columns, while preserving strict relational schema guarantees, foreign key referential integrity, multi-table joins, and full ACID multi-statement transaction guarantees across the rest of the database schema. Dedicated document stores often trade away cross-collection referential integrity and multi-document consistency without delivering superior throughput.
</details>

<details><summary>7. How do you find all candidate keys from a set of functional dependencies?</summary>

Put every attribute that never stands on a right side into the start set, because it belongs to every key. If the closure of this set is the whole relation, it is the only key. Otherwise add the other attributes in sets of growing size, compute each closure, and keep a set whose closure is the whole relation and that contains no smaller key. The search is exponential in the worst case, because a schema can have exponentially many keys.
</details>

<details><summary>8. A table after decomposition contains none of the listed dependencies. Is it in BCNF?</summary>

Not necessarily. Dependencies that only follow from the listed ones hold in the table too. With $A \to B$ and $BC \to D$, the table $(A,C,D,E)$ contains neither, but $AC \to D$ follows and $AC$ is not a key. Compute the closure of each set of its attributes under all dependencies, and keep only the attributes of the table.
</details>
