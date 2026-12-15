import React from "react";
import { Composition } from "remotion";
import { Week } from "./Week";
import { AGENT_FPS, AGENT_H, AGENT_W, AgentSubmission, agentFrames } from "./AgentSubmission";
import { PAY_FPS, PAY_H, PAY_W, PaySubmission, payFrames } from "./PaySubmission";
import { SUB_FPS, SUB_H, SUB_W, Submission, subFrames } from "./Submission";
import { STOCKS_FPS, STOCKS_H, STOCKS_W, Stocks, stocksFrames } from "./Stocks";
import { GROUPS_FPS, GROUPS_H, GROUPS_W, Groups, groupsFrames } from "./Groups";
import { UPDATE_FPS, UPDATE_H, UPDATE_W, Update, updateFrames } from "./Update";
import { FPS, HEIGHT, WIDTH, framesOf, type WeekProps } from "./types";

/** Placeholder content so the studio shows something. The real render passes in the week's CoinGecko data. */
const sample: WeekProps = {
  facts: { label: "Your watchlist", stocks: [], gainer: null, loser: null, busiest: null, mostHolders: null },
  scenes: [{ kind: "intro", text: "Here's your week in tokenized stocks.", seconds: 3 }],
};

export const Root: React.FC = () => (
  <>
  <Composition id="AgentSubmission" component={AgentSubmission} width={AGENT_W} height={AGENT_H} fps={AGENT_FPS} durationInFrames={agentFrames()} />
  <Composition id="PaySubmission" component={PaySubmission} width={PAY_W} height={PAY_H} fps={PAY_FPS} durationInFrames={payFrames()} />
  <Composition id="Submission" component={Submission} width={SUB_W} height={SUB_H} fps={SUB_FPS} durationInFrames={subFrames()} />
  <Composition id="Stocks" component={Stocks} width={STOCKS_W} height={STOCKS_H} fps={STOCKS_FPS} durationInFrames={stocksFrames()} />
  <Composition id="Groups" component={Groups} width={GROUPS_W} height={GROUPS_H} fps={GROUPS_FPS} durationInFrames={groupsFrames()} />
  <Composition id="Update" component={Update} width={UPDATE_W} height={UPDATE_H} fps={UPDATE_FPS} durationInFrames={updateFrames()} />
  <Composition
    id="Week" component={Week} width={WIDTH} height={HEIGHT} fps={FPS}
    durationInFrames={framesOf(sample.scenes)} defaultProps={sample}
    calculateMetadata={({ props }) => ({ durationInFrames: framesOf(props.scenes) })}
  />
  </>
);
