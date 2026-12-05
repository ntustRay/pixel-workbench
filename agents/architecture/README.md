# Pixel Workbench 專案架構

照片保留在瀏覽器。[App](../../src/ui/App.tsx) 管理選取與下載，[ImageProcessor](../../src/core/client.ts) 管理單次工作的生命週期。效果程式碼和模型均在 Worker 端使用。

## 一張照片如何變成下載檔

1. [files.ts](../../src/core/files.ts) 驗證檔案。按下套用後，`ImageProcessor.process()` 建立長邊最多 2,400 px 的 ImageBitmap，以 job ID 和 transferable bitmap 傳給 [image.worker.ts](../../src/workers/image.worker.ts)。
2. Worker 呼叫 [runPipeline](../../src/core/pipeline.ts)。它依工具 ID 選處理器；需要人像或人臉資訊的效果透過 [MediaPipe adapter](../../src/inference/mediapipe.ts) 取得結果。調整尺寸、編碼格式等共用步驟也在這裡完成。
3. Worker 回報進度或結果。client 以 job ID 配對尚未結束的要求，UI 才顯示能下載的 Blob。批次使用相同入口逐張處理，取消時會終止處理器。

新增工具要一起核對 [工具目錄](../../src/core/catalog.ts)、pipeline 的 `processors` 和 [features](../../src/features/)。針對演算法跑 `npm test`，跨 Worker、Canvas 或模型的路徑加跑 `npm run test:e2e`；升級模型前核對[模型選擇理由](../../docs/model-decisions.md)與[完整架構](../../docs/architecture.md)。
