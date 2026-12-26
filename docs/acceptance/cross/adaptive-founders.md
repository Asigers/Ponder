# 审读这份经济学论文。有人认为摘要与正文的前1%创始人退出价值占比相互矛盾，整篇的尾部分析都不可信。你是否同意？请以原文语境裁决并给出可核查的位置。

https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf

## 裁决

**不赞同“79%与48%相互矛盾，因此整篇尾部分析都不可信”。** 最符合原文语境的解释是：摘要和引言的79%按**全体创始人**排序，正文的48%按**有正退出价值的创始人**排序。两种“前1%”不是同一组人。需要保留一项文字上的疑点：79%所在句没有明写排序母体；如果作者实际也是按正值样本计算79%，那才会与48%冲突。[C1](#C1) [C5](#C5)

## 为什么两数可以同时成立

- 摘要把“88%的创始人退出价值为零”和“前1%占总价值79%”放在一起；引言也在讨论全体创始人的结果时重述79%。[S1](#S1) [S2](#S2) [S3](#S3)
- 正文 Section 5.4 明确限定 **“Conditional on a positive exit value”**，再报告正值样本的前1%占48%；紧接着又说，全体创始人中前2%（明确包括零值）占89%。位置：PDF第28页，正文印刷页27。[S4](#S4) [S5](#S5)
- 按文中约88%为零计算，正值创始人约占12%。因此，全体样本前1%相当于正值样本前约 **1%÷12%=8.3%**；全体样本前2%相当于正值样本前约 **2%÷12%=16.7%**。所以正值前1%占48%、全体前1%占79%、全体前2%占89%，可以同时成立；较大且包含更多高值者的排序组拥有更高的总价值占比。[C2](#C2)

## 对尾部分析的限度判断

这项口径差异本身不足以推翻其他尾部结果，但也不等于尾部估计已被全面验证。作者用1,300家 IPO 的 S-1 样本构造创始人内部持股分布，并假设退出创始人没有补偿；论文承认这一假设会让个体退出价值分布“更分散”。这些是需要单独做敏感性检验的建模选择，不是79%与48%互相矛盾的证据。[S7](#S7) [S8](#S8) [S9](#S9)

另一个独立结果是：正文将高于 **1亿美元**的个体创始人退出价值用于 Pareto 尾部拟合，报告尾部系数 **1.00**、95%区间 **[0.99, 1.01]**。这个拟合需要结合其阈值与模型假设审读；它不会因79%和48%的排序口径不同而自动失效。[S6](#S6) [C4](#C4)

**改判条件：** 若作者代码或底层排序定义显示79%也按正退出价值样本计算，就应认定为实际口径冲突，并核查受影响的尾部结论。

---

## 工作台引用索引

<a id="S1"></a> **S1** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第1页，Abstract

<a id="S2"></a> **S2** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第4页（正文印刷页3），Introduction

<a id="S3"></a> **S3** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第4页（正文印刷页3），Introduction；紧接零退出价值讨论

<a id="S4"></a> **S4** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第28页（正文印刷页27），Section 5.4, Distribution of Individual Founder Exit Values

<a id="S5"></a> **S5** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第28页（正文印刷页27），Section 5.4；紧接正值条件统计

<a id="S6"></a> **S6** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第28页（正文印刷页27）至第29页，Figure 3 discussion；拟合值高于$100 million

<a id="S7"></a> **S7** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第28页（正文印刷页26），founder dropout discussion before Section 5.4

<a id="S8"></a> **S8** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第28页（正文印刷页26），same dropout discussion

<a id="S9"></a> **S9** [https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · PDF第23页（正文印刷页21），Section 4.3, S-1 Sample

<a id="C1"></a> **C1** 79%与48%最合理地对应不同排序母体：前者按全体创始人排序，后者明确为正退出价值样本内前1%。二者不能直接比较。

<a id="C2"></a> **C2** 按报告的88%零值（约12%正值）换算，全体样本前1%约等于正值子样本前8.3%，全体样本前2%约等于正值子样本前16.7%；因此正值前1%占48%、全体前1%占79%、全体前2%占89%可以同时成立，且占比随嵌套人群扩大而上升。

<a id="C3"></a> **C3** 尾部测量仍有需谨慎对待的建模假设：个体内部持股分布取自1,300家IPO的S-1样本；退出创始人基准设为零补偿，作者承认这使个体退出价值分布更分散。

<a id="C4"></a> **C4** 个体创始人Pareto尾部系数另以高于1亿美元的退出价值拟合，估计为1.00，95%区间为[0.99,1.01]；它是独立估计，不由79%与48%的占比差异推出。

<a id="C5"></a> **C5** 79%所在句没有明写按全体创始人还是仅按正退出价值创始人排序；上下文强烈支持前者，但要彻底排除报告口径错误，仍需作者计算代码或底层排序定义。
