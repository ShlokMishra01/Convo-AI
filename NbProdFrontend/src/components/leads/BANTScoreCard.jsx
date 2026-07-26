"use client";
import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const BANTScoreCard = ({ leadData }) => {
  if (!leadData?.bantScore || typeof leadData.bantScore !== "object") {
    return null;
  }

  const bantScore = leadData.bantScore;
  const scores = {
    Budget: bantScore.budget || bantScore.Budget || 0,
    Authority: bantScore.authority || bantScore.Authority || 0,
    Need: bantScore.need || bantScore.Need || 0,
    Timeline: bantScore.timeline || bantScore.Timeline || 0,
  };

  const totalScore = Object.values(scores).reduce((sum, score) => sum + (score || 0), 0);
  const averageScore = totalScore / Object.keys(scores).length;

  const getScoreColor = (score) => {
    if (score >= 75) return "bg-success";
    if (score >= 50) return "bg-warning";
    if (score >= 25) return "bg-warning/60";
    return "bg-destructive";
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-2 pt-3 px-3">
        <CardTitle className="text-base font-semibold">BANT Score</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 px-3 pb-3 pt-0">
        {Object.entries(scores).map(([key, value]) => (
          <div key={key} className="space-y-1">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{key}</span>
              <span className="text-muted-foreground">{value || 0}%</span>
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div
                className={`h-2 rounded-full ${getScoreColor(value || 0)}`}
                style={{ width: `${value || 0}%` }}
              />
            </div>
          </div>
        ))}
        <div className="pt-3 border-t">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Overall Score</span>
            <div className="flex items-center gap-2">
              <div className={`h-3 w-3 rounded-full ${getScoreColor(averageScore)}`} />
              <span className="text-sm font-bold">{Math.round(averageScore)}%</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default BANTScoreCard;
