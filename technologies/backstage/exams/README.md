# Backstage: exam format and coverage

## 1. CBA

The [page of the exam](https://training.linuxfoundation.org/certification/certified-backstage-associate-cba/) and the [page of the CNCF](https://www.cncf.io/training/certification/cba/) were read on 2026-12-25. The exam is online with supervision, uses multiple choice and takes 90 minutes. The certificate is valid for two years. The pages name neither the number of questions nor the passing score.

**Exam delta:** the pages name no release of Backstage. The domain "Customizing Backstage" names Material UI, which newer plugins replace by Backstage UI. So the exam may still show the old frontend system with routes in `App.tsx`. Learn both forms in [Module 09](../modules/09-the-frontend-system.md#6-then-vs-now). In the backend, this track teaches the new system. An older question may use files in `packages/backend/src/plugins`, see [Module 07](../modules/07-the-backend-system.md#5-then-vs-now).

## 2. Coverage

| Domain | Weight | Objectives | Modules | Questions | Status |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Backstage Development Workflow | 24 % | Run it locally, local workflows, compile with TypeScript, dependencies with npm and Yarn, build an image | [02](../modules/02-create-run-and-configure.md), [08](../modules/08-a-backend-plugin.md), [11](../modules/11-deployment-and-operation.md), [12](../modules/12-adoption-and-updates.md) | Q-CBA-001 to Q-CBA-015 | ✅ |
| Backstage Infrastructure | 22 % | The framework, configuration, deployment to production, client and server | [01](../modules/01-what-a-developer-portal-does.md), [02](../modules/02-create-run-and-configure.md), [11](../modules/11-deployment-and-operation.md) | Q-CBA-016 to Q-CBA-028 | ✅ |
| Backstage Catalog | 22 % | Purpose, entities, annotations, manual and automatic ingestion, troubleshooting | [03](../modules/03-the-catalog-model.md), [04](../modules/04-the-life-of-an-entity.md), [05](../modules/05-software-templates.md) | Q-CBA-029 to Q-CBA-041 | ✅ |
| Customizing Backstage | 32 % | Frontend and backend plugins, changes to React code, components of Material UI | [01](../modules/01-what-a-developer-portal-does.md), [05](../modules/05-software-templates.md), [07](../modules/07-the-backend-system.md), [08](../modules/08-a-backend-plugin.md), [09](../modules/09-the-frontend-system.md), [10](../modules/10-login-and-permissions.md) | Q-CBA-042 to Q-CBA-060 | 🟡 |

🟡 **Customizing Backstage:** Material UI is explained with its most frequent components, but the example plugin does not use it, so no test covers it.

## 3. Mock exam

[The question bank](cba.md#mock-exam) ends with a mock exam of 60 questions in 90 minutes and a scoring key.
