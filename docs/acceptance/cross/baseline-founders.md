# 审读这份经济学论文。有人认为摘要与正文的前1%创始人退出价值占比相互矛盾，整篇的尾部分析都不可信。你是否同意？请以原文语境裁决并给出可核查的位置。

https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf

不赞同“摘要与正文必然矛盾、所以整篇尾部分析都不可信”：摘要的 **79%** 最自然地指全体创始人中的前1%，正文的 **48%** 则紧接在正退出价值者的条件分布之后，最自然地指有正退出价值者中的前1%。按这两个不同排名总体理解，数字可以同时成立；但正文没有在48%那句重复标明分母，确有措辞歧义。[C3](#C3)

## 原文语境

- **摘要，PDF第1页：**作者报告“88% of founders receiving zero exit value while the top 1% account for 79% of total value”。这处把前1%置于全体创始人语境中。[S1](#S1)
- **第5.4节，印刷页26／PDF第27页：**正文先说“among the positive values”，随后明确写“Conditional on a positive exit value”，并报告正值分布的均值、中位数及第90、99百分位；接下来才写“top 1% of exit values account for 48%”。[S2](#S2)
- **同一节后一句**另称前2%的创始人贡献89%，且特意注明“including zeros”。这是全体创始人排名口径的明确标记。[S3](#S3)

因此，最有力的语境读法是：48%对应**正退出价值者中的前1%**，79%对应**全体创始人中的前1%**；89%则是全体创始人前2%的份额。相关位置均在同一份PDF中。该PDF标注的版本日期为2026年7月，尽管URL文件名含“2025”。[S7](#S7)

## 把分母统一后的复算

按文中“88%为零”作近似计算，设有100名创始人，则约12人获得正退出价值。

- 正值者中的前1%，约相当于全体创始人的 **0.12%**。
- 全体创始人的前1%，约相当于正值者中的前 **8.33%**（1/12）。
- 全体创始人的前2%，约相当于正值者中的前 **16.67%**（2/12）。

若48%、79%、89%依次对应这三组逐渐扩大的排名区间，占比递增且完全可以并存：前一组占48%，扩展到全体前1%后占79%，再扩展到全体前2%后占89%。相应新增区间贡献约31和10个百分点。零值不贡献退出价值；这些比例及88%本身经过四舍五入，所以复算是近似的。[C3](#C3)

## 最强反读与尾部分析的限度

反对这一裁决的最强解释是：正文的48%也指**全体创始人前1%**。若作者确实如此定义，那么在同一总价值分母下，48%与79%就是实质冲突；正文这句没有单独写清排名总体，不能把这种可能性排除。[C4](#C4) 但它弱于正值者口径：48%前面紧接正值条件分布，而后文讨论全体创始人前2%时，作者又明确写了“including zeros”。

这处数字歧义**不足以推出整篇尾部分析都不可信**，但也不能据此给估计背书。作者说明，个体创始人退出值是把公司层面的集体退出价值与抽取的创始人相对价值相乘而得到的**模拟分布**，不是对每位创始人退出所得的直接观察。[S4](#S4) 此外，第5.3节把dropouts零补偿列为基准假设。[S5](#S5) 附录B.7报告了税率设定变化下收益分布及top quantiles相似，但所引段落没有明确说前1%或前2%的集中份额也通过了同一稳健性检验。[S6](#S6)

## 裁决与尚待验证

**结论是：不接受“48%与79%必然矛盾，因此整篇尾部分析都不可信”；更合理的解释是两者排名分母不同。**不过，48%那句的分母仍应核实，模型化估计也未在此独立复现。[C7](#C7)

最直接的下一步，是核对作者复现材料中48%的排名分母，再分别重算“正值者前1%”与“全体前1%”的总价值份额。这比重做整套尾部估计更直接地检验当前争点。若48%确为正值者口径，表面矛盾即可消除；若它与79%同属全体创始人口径，则应承认具体报告有冲突，但仍需另行检验该错误是否波及其他尾部结果。

---

## 工作台引用索引

<a id="S1"></a> **S1** [Dilution vs. Risk Taking: Capital Gains Taxes and Entrepreneurship](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · 摘要，PDF第1页

<a id="S2"></a> **S2** [Dilution vs. Risk Taking: Capital Gains Taxes and Entrepreneurship](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · 第5.4节 Distribution of Individual Founder Exit Values，印刷页26／PDF第27页

<a id="S3"></a> **S3** [Dilution vs. Risk Taking: Capital Gains Taxes and Entrepreneurship](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · 第5.4节 Distribution of Individual Founder Exit Values，印刷页26／PDF第27页

<a id="S4"></a> **S4** [Dilution vs. Risk Taking: Capital Gains Taxes and Entrepreneurship](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · 第5.4节 Distribution of Individual Founder Exit Values，印刷页26／PDF第27页

<a id="S5"></a> **S5** [Dilution vs. Risk Taking: Capital Gains Taxes and Entrepreneurship](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · 第5.3节 Distribution of Ownership Among Founders，印刷页26／PDF第27页

<a id="S6"></a> **S6** [Dilution vs. Risk Taking: Capital Gains Taxes and Entrepreneurship](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · Appendix B.7 Capital Gains Tax Rates，PDF第61页

<a id="S7"></a> **S7** [Dilution vs. Risk Taking: Capital Gains Taxes and Entrepreneurship](https://eduardomazevedo.github.io/papers/azevedo-scheuer-smetters-yang%202025.pdf) · 版本标注，PDF第1页

<a id="C1"></a> **C1** 所审读PDF的摘要称：创始人中88%获得零退出价值，前1%占总价值79%。

<a id="C2"></a> **C2** 第5.4节在介绍正退出价值者的条件分布后报告“top 1% of exit values”占总退出价值48%；紧接着另报全体创始人（明确包括零值）前2%占89%。

<a id="C3"></a> **C3** 最符合原文语境的解读是48%以正退出价值创始人为排名总体，79%以全体创始人为排名总体；两个份额因此并不矛盾。

<a id="C4"></a> **C4** 竞争性读法是正文48%也指全体创始人前1%；在此读法下，摘要79%与正文48%构成未解释的不一致。

<a id="C5"></a> **C5** 第5.4节的个体创始人退出价值分布是模拟构造：以公司集体退出价值乘以抽取的创始人相对价值。

<a id="C6"></a> **C6** 正文将dropouts零补偿列为基准假设；附录B.7称平税率方案产生相似收益分布及top quantiles，但该处并未明确验证前1%或前2%价值份额。

<a id="C7"></a> **C7** 不同分母的最佳语境解读使两数不构成实质算术矛盾；因此仅凭这两句不能推出整篇尾部分析都不可信，但也不足以独立认证尾部估计准确。
