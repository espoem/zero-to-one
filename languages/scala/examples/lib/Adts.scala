package scalafp.lib

import scala.annotation.tailrec
import scala.util.boundary
import scala.util.boundary.break

enum MyList[+A]:
  case Nil
  case Cons(head: A, tail: MyList[A])

  def headOption: Option[A] = this match
    case Nil        => None
    case Cons(h, _) => Some(h)

object MyList:
  def apply[A](xs: A*): MyList[A] =
    xs.foldRight(Nil: MyList[A])((h, acc) => Cons(h, acc))

  @tailrec
  def foldLeft[A, B](xs: MyList[A], acc: B)(f: (B, A) => B): B = xs match
    case Nil        => acc
    case Cons(h, t) => foldLeft(t, f(acc, h))(f)

  def reverse[A](xs: MyList[A]): MyList[A] =
    foldLeft(xs, Nil: MyList[A])((acc, h) => Cons(h, acc))

  def map[A, B](xs: MyList[A])(f: A => B): MyList[B] =
    val reversed = foldLeft(xs, Nil: MyList[B])((acc, h) => Cons(f(h), acc))
    reverse(reversed)

  def toList[A](xs: MyList[A]): List[A] =
    foldLeft(reverse(xs), List.empty[A])((acc, h) => h :: acc)

enum Expr[A]:
  case IntLit(value: Int) extends Expr[Int]
  case BoolLit(value: Boolean) extends Expr[Boolean]
  case Add(lhs: Expr[Int], rhs: Expr[Int]) extends Expr[Int]
  case Eq[B](lhs: Expr[B], rhs: Expr[B]) extends Expr[Boolean]
  case If[B](cond: Expr[Boolean], onTrue: Expr[B], onFalse: Expr[B]) extends Expr[B]

def eval[A](expr: Expr[A]): A = expr match
  case Expr.IntLit(v)  => v
  case Expr.BoolLit(b) => b
  case Expr.Add(l, r)  => eval(l) + eval(r)
  case Expr.Eq(l, r)   => eval(l) == eval(r)
  case Expr.If(c, tBranch, fBranch) =>
    if eval(c) then eval(tBranch) else eval(fBranch)

def firstDuplicate(xs: List[Int]): Either[String, Int] =
  boundary:
    val seen = scala.collection.mutable.HashSet.empty[Int]
    for x <- xs do if !seen.add(x) then break(Right(x))
    Left("no duplicate found")
