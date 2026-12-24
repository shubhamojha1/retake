defmodule Retake.Format do
  @moduledoc """
  The two shapes a video can have: `"vertical"` (Shorts, Reels) and `"horizontal"` (YouTube).
  One place for what follows from the choice: the frame size and which way pictures should lie.
  """

  @sizes %{"vertical" => {1080, 1920}, "horizontal" => {1920, 1080}}

  @type t :: String.t()

  def default, do: "vertical"
  def names, do: ["vertical", "horizontal"]
  def valid?(format), do: is_map_key(@sizes, format)

  @doc "The frame size, `{width, height}`."
  @spec size(t()) :: {pos_integer(), pos_integer()}
  def size(format), do: Map.fetch!(@sizes, format)

  @doc "Every allowed frame size."
  def sizes, do: Map.values(@sizes)

  @doc "The orientation to ask a stock or image provider for."
  @spec orientation(t()) :: String.t()
  def orientation("vertical"), do: "portrait"
  def orientation("horizontal"), do: "landscape"

  @doc "Whether a picture of this size lies the way the frame does. A square one does not."
  @spec fits?(t(), pos_integer(), pos_integer()) :: boolean()
  def fits?("vertical", width, height), do: height > width
  def fits?("horizontal", width, height), do: width > height
end
